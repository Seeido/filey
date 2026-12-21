import { beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { app } from "../../app.js";
import { refreshTokens, users } from "../../db/schema.js";
import { db } from "../../db/index.js";
import { eq } from "drizzle-orm";
import {
  createUserIfEmailFree,
  findRefreshTokenByHash,
  insertRefreshToken,
} from "./auth.queries.js";
import {
  hashRefreshToken,
  JWT_EXP,
  REFRESH_TOKEN_TTL_IN_MS,
  verifyAccessToken,
} from "./auth.tokens.js";

async function getUserById(id: string) {
  const [result] = await db.select().from(users).where(eq(users.id, id));
  return result;
}

vi.mock("./auth.queries.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./auth.queries.js")>();
  return {
    ...actual,
    createUserIfEmailFree: vi.fn(actual.createUserIfEmailFree),
    insertRefreshToken: vi.fn(actual.insertRefreshToken),
  };
});

describe("POST /auth/register", () => {
  beforeEach(async () => {
    await db.delete(users);
    vi.resetAllMocks();
  });

  it("accepts valid request with maximum email and password lengths", async () => {
    const reqBody = {
      // 254 chars, the max
      email: "a".repeat(246) + "@mail.co",
      // 1,000 chars, the max
      password: "bloby".repeat(200),
    };
    const response = await request(app).post("/auth/register").send(reqBody);

    expect(response.status).toBe(201);
    expect(response.body.id).toBeDefined();

    const raw = JSON.stringify(response.body);
    expect(raw).not.toContain(reqBody.password);
    expect(raw).not.toContain("$argon2id$");

    const dbEntry = await getUserById(response.body.id);
    expect(dbEntry.id).toBe(response.body.id);
    expect(dbEntry.passwordHash).not.toBe(reqBody.password);
    expect(dbEntry.passwordHash.startsWith("$argon2id$")).toBe(true);
  });

  it("rejects invalid request body", async () => {
    const reqBody = {
      blob: "bleh",
    };
    const response = await request(app).post("/auth/register").send(reqBody);

    expect(response.status).toBe(400);
    expect(response.body.fields.email).toBeDefined();
    expect(response.body.fields.password).toBeDefined();
  });

  it.each([
    { case: "an invalid email", email: "geeg", password: "agoodpassword?" },
    {
      case: "an email too long",
      email: "a".repeat(247) + "@mail.co", // 255 characters
      password: "somepassword",
    },
  ])("rejects $case", async ({ email, password }) => {
    const response = await request(app)
      .post("/auth/register")
      .send({ email, password });

    expect(response.status).toBe(400);
    expect(response.body.fields.email).toBeDefined();
    expect(response.body.fields.password).not.toBeDefined();
  });

  it.each([
    {
      case: "a password too short",
      email: "normal@mail.co",
      password: "1234567",
    },
    {
      case: "a password too long",
      email: "normal@mail.co",
      password: "z".repeat(1001),
    },
  ])("rejects $case", async ({ email, password }) => {
    const response = await request(app)
      .post("/auth/register")
      .send({ email, password });

    expect(response.status).toBe(400);
    expect(response.body.fields.email).not.toBeDefined();
    expect(response.body.fields.password).toBeDefined();
  });

  it("accepts an 8-character password, then rejects the same email with different case and spacing", async () => {
    const firstResponse = await request(app).post("/auth/register").send({
      email: "normal@mail.co",
      password: "12345678",
    });
    expect(firstResponse.status).toBe(201);

    const secondResponse = await request(app).post("/auth/register").send({
      email: "    NorMAl@maIl.co ",
      password: "12345678",
    });

    expect(secondResponse.status).toBe(409);
    expect(secondResponse.body.error).toBe("Email already in-use");
  });

  it("returns 500 on internal/db error", async () => {
    vi.mocked(createUserIfEmailFree).mockRejectedValueOnce(
      new Error("Some unkown error"),
    );
    const response = await request(app).post("/auth/register").send({
      email: "normal@mail.co",
      password: "wowjuicypassword",
    });

    expect(response.status).toBe(500);
    expect(response.body.error).toBe("Internal Server Error");
  });
});

describe("POST /auth/login", () => {
  let userId: string;
  const credentials = {
    email: "example@mail.co",
    password: "password!C00L",
  };

  beforeEach(async () => {
    await db.delete(users); // also deletes refresh_tokens rows (FK onDelete: "cascade")
    vi.resetAllMocks();

    const response = await request(app)
      .post("/auth/register")
      .send(credentials);
    expect(response.status).toBe(201);
    userId = response.body.id;
  });

  it("returns correct response and saves refresh token hash under logged-in user", async () => {
    const before = Date.now();
    const response = await request(app).post("/auth/login").send(credentials);
    const after = Date.now();

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      userId,
      accessToken: expect.any(String),
      tokenType: "Bearer",
      expiresIn: JWT_EXP,
      refreshToken: expect.any(String),
    });
    expect(verifyAccessToken(response.body.accessToken)).toEqual({ userId });

    const stored = await findRefreshTokenByHash(
      hashRefreshToken(response.body.refreshToken),
    );
    expect(stored).toBeDefined();
    expect(stored.userId).toBe(userId);
    expect(stored.usedAt).toBeNull();
    expect(stored.revokedAt).toBeNull();
    expect(stored.replacedBy).toBeNull();

    // expiresAt is computed inside the request so it must fall within this window
    const expiresAt = stored.expiresAt.getTime();
    expect(expiresAt).toBeGreaterThanOrEqual(before + REFRESH_TOKEN_TTL_IN_MS);
    expect(expiresAt).toBeLessThanOrEqual(after + REFRESH_TOKEN_TTL_IN_MS);
  });

  it("normalizes emails to match correctly", async () => {
    const response = await request(app).post("/auth/login").send({
      email: "   ExamPLE@mail.co ",
      password: credentials.password,
    });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      userId,
      accessToken: expect.any(String),
      tokenType: "Bearer",
      expiresIn: JWT_EXP,
      refreshToken: expect.any(String),
    });
    expect(verifyAccessToken(response.body.accessToken)).toEqual({ userId });
  });

  it("starts a separate session (new token and family) on each login", async () => {
    const first = await request(app).post("/auth/login").send(credentials);
    const second = await request(app).post("/auth/login").send(credentials);

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(first.body.refreshToken).not.toBe(second.body.refreshToken);

    const firstStored = await findRefreshTokenByHash(
      hashRefreshToken(first.body.refreshToken),
    );
    const secondStored = await findRefreshTokenByHash(
      hashRefreshToken(second.body.refreshToken),
    );
    expect(firstStored.familyId).not.toBe(secondStored.familyId);
  });

  it.each([
    {
      case: "both fields missing",
      body: { mail: "example@mail.co", passsomething: "password!C00L" },
      fields: { email: expect.any(Array), password: expect.any(Array) },
    },
    {
      case: "password missing",
      body: { email: "example@mail.co", passsomething: "password!C00L" },
      fields: { password: expect.any(Array) },
    },
  ])("rejects wrong request shape ($case)", async ({ body, fields }) => {
    const response = await request(app).post("/auth/login").send(body);

    expect(response.status).toBe(400);
    expect(response.body).toStrictEqual({ error: "Invalid request", fields });
  });

  it.each([
    {
      case: "an invalid email and an empty password",
      body: { email: "bruh@net", password: "" },
      fields: { email: expect.any(Array), password: expect.any(Array) },
    },
    {
      case: "a password too long",
      body: { email: "example@mail.co", password: "b".repeat(1001) },
      fields: { password: expect.any(Array) },
    },
  ])("rejects $case", async ({ body, fields }) => {
    const response = await request(app).post("/auth/login").send(body);

    expect(response.status).toBe(400);
    expect(response.body).toStrictEqual({ error: "Invalid request", fields });
  });

  it.each([
    {
      case: "a wrong password",
      email: credentials.email,
      password: "wrongPassword!1",
    },
    {
      case: "an unknown email",
      email: "nobody@mail.co",
      password: credentials.password,
    },
    {
      case: "a short non-empty password",
      email: credentials.email,
      password: "1234567",
    },
  ])(
    "returns 401 for $case and stores no refresh token",
    async ({ email, password }) => {
      const response = await request(app)
        .post("/auth/login")
        .send({ email, password });

      expect(response.status).toBe(401);
      expect(response.body).toStrictEqual({
        error: "Invalid email or password",
      });
      expect(await db.select().from(refreshTokens)).toHaveLength(0);
    },
  );

  it("returns 500 without leaking details on internal/db error", async () => {
    vi.mocked(insertRefreshToken).mockRejectedValueOnce(
      new Error("something isn't working"),
    );

    const response = await request(app).post("/auth/login").send(credentials);

    expect(response.status).toBe(500);
    expect(response.body).toStrictEqual({ error: "Internal Server Error" });
    expect(await db.select().from(refreshTokens)).toHaveLength(0);
  });
});

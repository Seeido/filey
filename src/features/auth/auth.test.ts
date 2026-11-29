import { beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { app } from "../../app.js";
import { users } from "../../db/schema.js";
import { db } from "../../db/index.js";
import { eq } from "drizzle-orm";
import { createUserIfEmailFree } from "./auth.queries.js";

async function getUserById(id: string) {
  const [result] = await db.select().from(users).where(eq(users.id, id));
  return result;
}

vi.mock("./auth.queries.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./auth.queries.js")>();
  return {
    ...actual,
    createUserIfEmailFree: vi.fn(actual.createUserIfEmailFree),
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
    expect(dbEntry.hashedPassword).not.toBe(reqBody.password);
    expect(dbEntry.hashedPassword.startsWith("$argon2id$")).toBe(true);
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

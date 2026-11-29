import express from "express";
import { describe, expect, it } from "vitest";
import request from "supertest";
import { app } from "../app.js";
import { Writable } from "node:stream";
import { createRequestLogger } from "./requestLogger.js";
import { DrizzleQueryError } from "drizzle-orm";
import { PostgresError } from "postgres";
import { createLogger } from "../lib/logger.js";

describe("requestLogger", () => {
  it("adds a UUID X-Request-Id to every response", async () => {
    const response = await request(app).get("/doesnt-exist");
    expect(response.status).toBe(404);

    expect(response.headers["x-request-id"]).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
  });

  it("generates a unique ID for every request", async () => {
    const response1 = await request(app).get("/does-not-exist");
    const response2 = await request(app).get("/does-not-exist");

    const id1 = response1.headers["x-request-id"];
    const id2 = response2.headers["x-request-id"];

    expect(id1).not.toBe(id2);
  });

  it("uses error serializer to sanitize DrizzleQueryErrors", async () => {
    const PLANTED_EMAIL = "secret@mail.co";
    const PLANTED_HASH = "argon2id$hashbruh";

    const logs: string[] = [];
    const stream = new Writable({
      write(chunk, _encoding, callback) {
        logs.push(chunk.toString());
        callback();
      },
    });
    const testApp = express();
    testApp.use(createRequestLogger(createLogger("info", stream)));
    testApp.get("/error", (_req, res) => {
      res.err = new DrizzleQueryError(
        'insert into "users" ("email", "hashed_password") values ($1, $2)',
        [PLANTED_EMAIL, PLANTED_HASH],
        new PostgresError({
          message:
            'new row for relation "users" violates check constraint "users_email_check"',
          code: "23514",
          detail: `Failing row contains (${PLANTED_EMAIL}, ${PLANTED_HASH}).`,
        }),
      );
      res.status(500).end();
    });

    await request(testApp).get("/error");
    expect(logs).toHaveLength(1);
    const raw = logs[0];

    expect(raw).not.toContain(PLANTED_EMAIL);
    expect(raw).not.toContain(PLANTED_HASH);

    const error = JSON.parse(raw).err;
    expect(error.type).toBe("DrizzleQueryError");
    expect(error.cause.type).toBe("PostgresError");
    expect(error.cause.code).toBe("23514");
  });
});

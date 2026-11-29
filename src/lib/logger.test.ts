import { beforeEach, describe, expect, it } from "vitest";
import { createLogger } from "./logger.js";
import { Writable } from "node:stream";
import { DrizzleQueryError } from "drizzle-orm";
import { PostgresError } from "postgres";

describe("createLogger()", () => {
  const logs: string[] = [];
  const stream = new Writable({
    write(chunk, _encoding, callback) {
      logs.push(chunk.toString());
      callback();
    },
  });
  const logger = createLogger("info", stream);

  beforeEach(() => {
    logs.length = 0;
  });

  it("doesn't leak sensitive info", () => {
    logger.info({
      req: {
        id: "69420",
        method: "GET",
        url: "/ballz",
        query: {},
        params: {},
        headers: {
          accept: "application/json, text/plain, */*",
          "user-agent": "bruno-runtime/4.3.0",
          authorization: "juicy authorization secret stuff",
          cookie: "yummy request cookies",
          "accept-encoding": "gzip, compress, deflate, br",
          host: "localhost:8080",
          connection: "keep-alive",
        },
        remoteAddress: "::1",
        remotePort: 55785,
      },
      res: {
        headers: {
          "set-cookie": "yummy response cookies",
        },
      },
    });

    expect(logs).toHaveLength(1);
    const raw = logs[0];
    const entry = JSON.parse(raw);

    expect(entry.req.headers.authorization).toBe("[Redacted]");
    expect(entry.req.headers.cookie).toBe("[Redacted]");
    expect(entry.res.headers["set-cookie"]).toBe("[Redacted]");

    expect(raw).not.toContain("juicy authorization secret stuff");
    expect(raw).not.toContain("yummy request cookies");
    expect(raw).not.toContain("yummy response cookies");
  });

  it("uses error serializer to sanitize DrizzleQueryErrors", () => {
    const PLANTED_EMAIL = "secret@mail.co";
    const PLANTED_HASH = "argon2id$hashbruh";
    logger.error(
      new DrizzleQueryError(
        'insert into "users" ("email", "hashed_password") values ($1, $2)',
        [PLANTED_EMAIL, PLANTED_HASH],
        new PostgresError({
          message:
            'new row for relation "users" violates check constraint "users_email_check"',
          code: "23514",
          detail: `Failing row contains (${PLANTED_EMAIL}, ${PLANTED_HASH}).`,
        }),
      ),
      "failed to create user",
    );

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

import { DrizzleQueryError } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { serializeError } from "./errorSerializer.js";
import { PostgresError } from "postgres";
import { pino } from "pino";

const PLANTED_EMAIL = "secret@mail.co";
const PLANTED_HASH = "$argon2id$hashbruh";

const testErr = new Error("oopsies");
const drizzleErr = new DrizzleQueryError(
  'insert into "users" ("email", "hashed_password") values ($1, $2)',
  [PLANTED_EMAIL, PLANTED_HASH],
  new PostgresError({
    message:
      'new row for relation "users" violates check constraint "users_email_check"',
    code: "23514",
    detail: `Failing row contains (${PLANTED_EMAIL}, ${PLANTED_HASH}).`,
  }),
);

describe("serializeError()", () => {
  it.each([
    ["raw", () => testErr],
    ["pre-serialized", () => pino.stdSerializers.err(testErr)],
  ])("preserves error type and message (%s)", (_label, makeInput) => {
    const result = serializeError(makeInput());

    expect(result).toMatchObject({
      type: "Error",
      message: "oopsies",
    });
  });

  it.each([
    ["raw", () => drizzleErr],
    ["pre-serialized", () => pino.stdSerializers.err(drizzleErr)],
  ])(
    "filters sensitive info and preserves types from DrizzleQueryErrors (%s)",
    (_label, makeInput) => {
      const result = serializeError(makeInput());

      const resultStr = JSON.stringify(result);
      expect(resultStr).not.toContain(PLANTED_EMAIL);
      expect(resultStr).not.toContain(PLANTED_HASH);

      const resultObj = JSON.parse(resultStr);
      expect(resultObj.type).toBe("DrizzleQueryError");
      expect(resultObj.cause.type).toBe("PostgresError");
      expect(resultObj.cause.code).toBe("23514");
    },
  );
});

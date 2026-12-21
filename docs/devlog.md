# Devlog

## 28-29 Oct 2026: Planning

- Picked a mini-Dropbox-style file storage service as the showcase project, built layer by layer.
- File storage = API server + metadata in Postgres + bytes in a blob store. Local disk counts as a blob store; S3 comes in layer 2.
- Layer 1 scoped as a walking skeleton: sign up, log in, upload, list, download, delete, folders.
- Designing everything upfront was overwhelming. Designed the overall roadmap and switched to designing each feature before building it.

## 2-4 Nov 2026: Project setup

- Node + TypeScript + Express + Postgres + Drizzle. Migrations through drizzle-kit (generate + migrate), not run automatically on startup.
- Separate test database. Each npm script names its env file. A guard refuses to run tests or test migrations unless `DB_URL` points at `filey_test`.
- `--env-file` doesn't lock `process.env`. drizzle-kit loads `.env` on its own too. Which is why `migrate:test` doesn't throw when PORT isn't available in `.env.test` but is in `.env`. Existing variables aren't overwritten, so `.env.test` still wins.
- `parsePort` is a pure function (value passed, not env key), removed all the env stubbing from its tests. Awkward-to-test code is usually a design hint.
- Split tsconfigs: so tsconfig.json gives me type checking everywhere, but build config only compiles `src`.

## 5 Nov 2026: Logging

- pino for logging. pino-pretty only in the `dev` script via a pipe so the app itself doesn't have to deal with environments.
- `LOG_LEVEL` optional, defaults to `info`, validated against pino's own level names.
- A bug the tests approved: `parseLoggingLevel` lowercased for the check but returned the original. Expected values in tests should be literals, not computed with the same logic as the code.

## 6 Nov 2026: Health endpoint and timeouts

- Split building the app (`app.ts`) from starting it (`index.ts`) so tests can import the app without opening a port.
- Routers don't import the app, `app.ts` mounts them under a prefix. Avoids circular imports.
- `withTimeoutMs`: units belong in function names, clear the timer in `finally`, type the timeout promise as `Promise<never>` so `T` survives the race.

## 8 Nov 2026: Endpoint tests

- Fake timers: the synchronous `advanceTimersByTime` is enough unless a timer is scheduled after a promise resolves.
- Test endpoints with supertest. `vi.mock` for the whole queries module, since apparently spying on ES module exports doesn't work reliably.
- `result.body` is only filled for parsed formats like JSON. A plain-text leak would pass a body check. Assert on `result.text`, and check headers too.

## 10 Nov 2026: Logging HTTP requests

- The base logger (`logger.ts`) doesn't just log but now also redacts sensitive information. Redaction at the base/lowest level makes sure child loggers inherit redaction.
- Redaction tests build their own logger to be able to check the logs and pass log level "info" in case `.env.test` has it set as something else. The log length check makes sure an empty capture can’t pass.
- pino-http is used on top of pino. pino alone can be used to create Express.js middleware for all this but pino-http makes it simpler and accounts for all the edgecases I could miss.
- The request logger (`requestLogger.ts`) also sets headers like `X-Request-Id` since it's a middleware used for all endpoints anyways.
- Have handlers use `req.log` (provided by the requestLogger middleware) to log errors instead of the base logger to automatically include request info as its id, method, url, etc.

## 14-20 Nov 2026: Error handling

- Error handling is a central process living in the outermost layer. Services just throw errors with a kind. This way it's not dependent on HTTP, and a different layer (like CLI) can be easily implemented.
- Catch only what you can give meaning to. Rethrow everything else, since swallowing errors hides bugs.
- Rely on pino-http to include the error in the summary line (res.err = err) instead of logging manually, since that'd create two logs for no reason, one without context.

## 16-29 Nov 2026: User registration, Error serialization

- Since the walking skeleton is API first (no frontend yet, tetsing with Bruno), I'll send and receive credentials in a JSON body for now.
- The citext extension in Postgres must be enabled manually. I did it at the top of the first migration that needs it.
- Policy rules are validated in the app layer as they can change. Data integrity rules are what's validated in the DB.
- Normalizing Unicode input for registration is a must, as the same character can be encoded in different ways.
- I set `onConflictDoNothing` on the email column when creating a new user plus `returning`. This way it's clear an empty result means the email is taken. While anything Drizzle throws is unexpected and goes to the error handler.
- Sensitive fields from DB operations should be excluded at the query level for a safer approach.
- Use an error serializer in the logger to sanitize DB errors thrown by Drizzle, as they can contain sensitive data.
- Error serializers have to be set for pino-http even if already set in pino as pino-http's child loggers override the serializers with their own default.
- Setting an error serializer for pino replaces its default behavior completely while pino-http calls it with the output of pino's standard serializer, with the original error available on `.raw`.
- Drizzle errors are logged with only the error types, codes, query text and stack frames. Both error messages and the Postgres `detail` are dropped, since they can contain the values being inserted (email, password hash). The Postgres message is the only real loss for debugging, its code stands in for it.
- Drizzle records the migrations it already ran in the database, so manual changes to the DB can't be fixed by just running the migration again, unless its record is removed from Drizzle's migrations table/record (only works for the latest one) or the whole DB is reset.
- Mocking works on the entire imported module and changes its behavior for every file that imports it within the same test file. And since every import of the module now returns the mock, you need `importOriginal` to get the real implementation (e.g. as the mocked function's default behavior). To change a function's behavior per test, it has to be a `vi.fn()`.

## 13-14 Dec 2026: JWT access tokens

- JWTs are signed, not encrypted. Never include sensitive data in the payload.
- The JWT secret belongs in config with no default since anyone with the secret can forge tokens for any user.
- The tokens' lifetime period, signing algorithm, and issuer are constants in `auth.tokens.ts`.
- Specifying the signing algorithm again when verifying protects against algorithm confusion attacks.

## 15-17 Dec 2026: Refresh tokens

- A refresh token is just an opaque value: 32 random bytes base64url-encoded into 43 characters.
- Refresh tokens are stored in DB as hashes just like passwords but it's an SHA-256 fast hash which is secure enough given its high entropy compared to passwords.
- Store refresh token hashes in a `bytea` column instead of a hex `text` string. It’s half the size (32 bytes vs 64 chars) and avoids hex casing/encoding mismatches. It takes `Buffer` type values.
- When a column is set as unique in Postgres, it's indexed by default. That's the case for the `token_hash` column.
- A rotation with reuse detection approach is what I'm going for currently. Using a `family_id` column to keep track of which session a token belongs to so the whole session can be revoked on a token reuse.
- Every refresh token gets a fresh 7-day TTL, so a session ends after 7 days of inactivity but has no absolute limit while the user keeps refreshing.

## 21 Dec 2026: User login

- Passwords should never be validated against the password policy at login to avoid locking out pre-existing users on policy changes. Though I still check the max length to protect against DoS attacks.
- Always run `verifyPassword` against a dummy hash when the email doesn't exist (to keep response time identical) and return the same error message either way. This keeps login from being used to check which emails are registered.
- It's always a good idea to narrow input types as much as possible.
- Include `tokenType` in token response so client knows how to send the access token (in the `Authorization: Bearer ...` header).

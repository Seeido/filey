# 001: Sanitize database errors before logging

Date: 2026-11-29

## Status

Accepted

## Context

Drizzle query and Postgres errors include the query values (email, password hash) in their fields. Logging these errors as-is writes sensitive data into the logs.

## Decision

A custom error serializer used by the loggers sanitizes the errors so they only include the error types, codes, query test and stack frames, removing all fields that might contain sensitive data.

## Options Considered

**Keep the Postgres message, drop only `detail`:** rejected because some Postgres messages still contain values (e.g. "invalid input syntax for type uuid: …").

**Don't log database errors at all:** rejected because the type, code, query and call path are needed for debugging.

## Consequences

Positive:

- Query values no longer appear in logs.
- The query text (with `$1`, `$2` placeholders) and the call path through the app are still logged, which covers most debugging.

Negative:

- The Postgres message is lost, its code (e.g. `42P01`, `23514`) has to be looked up instead.

Follow-ups:

- Only top-level Drizzle errors are sanitized. Wrapping one inside another error would bring the leak back.

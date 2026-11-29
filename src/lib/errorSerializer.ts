import { pino } from "pino";
import { DrizzleQueryError } from "drizzle-orm";

// Through pino-http, this receives a pre-serialized error by pino's standard serializer
export function serializeError(input: unknown) {
  const err = (input as { raw?: unknown } | null)?.raw ?? input; // pino-http stores the original error in "raw"

  // This only handles Drizzle errors at the top level, so they must not be wrapped!
  if (err instanceof DrizzleQueryError) {
    return {
      type: "DrizzleQueryError",
      query: err.query,
      stack: stripStackMessage(err.stack),
      cause: serializeCause(err.cause),
    };
  }

  // Serializing an error twice, relabels its type as "object".
  return err === input ? pino.stdSerializers.err(err as Error) : input;
}

function serializeCause(cause: unknown) {
  if (!(cause instanceof Error)) {
    return undefined;
  }

  return {
    type: cause.constructor.name,
    code: "code" in cause ? cause.code : undefined,
    stack: stripStackMessage(cause.stack),
  };
}

function stripStackMessage(stack: string | undefined) {
  return stack
    ?.split("\n")
    .filter((line) => line.trimStart().startsWith("at "))
    .join("\n");
}

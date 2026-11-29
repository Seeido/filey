import { pinoHttp } from "pino-http";
import { logger } from "../lib/logger.js";
import { serializeError } from "../lib/errorSerializer.js";
import type { Logger } from "pino";

export function createRequestLogger(logger: Logger) {
  return pinoHttp({
    logger,
    // For now, we won't use client-sent IDs, for safety reasons
    genReqId: (_req, res) => {
      const id = crypto.randomUUID();
      res.setHeader("X-Request-Id", id);
      return id;
    },
    customLogLevel: (_req, res, err) => {
      if (res.statusCode >= 400 && res.statusCode < 500) {
        return "warn";
      } else if (res.statusCode >= 500 || err) {
        return "error";
      }
      return "info";
    },
    serializers: {
      err: serializeError,
    },
  });
}

export const requestLogger = createRequestLogger(logger);

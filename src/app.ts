import express from "express";
import { requestLogger } from "./middleware/requestLogger.js";
import { healthRouter } from "./features/health/health.router.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { authRouter } from "./features/auth/auth.router.js";

export const app = express();

app.use(requestLogger);
app.use(express.json());

app.use("/health", healthRouter);
app.use("/auth", authRouter);

app.use(errorHandler);

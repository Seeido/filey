import express from "express";
import { registerHandler } from "./auth.handler.js";

export const authRouter = express.Router();

authRouter.post("/register", registerHandler);

import express from "express";
import { loginHandler, registerHandler } from "./auth.handler.js";

export const authRouter = express.Router();

authRouter.post("/register", registerHandler);
authRouter.post("/login", loginHandler);

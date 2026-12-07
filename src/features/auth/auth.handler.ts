import type { Request, Response } from "express";
import {
  loginInputSchema,
  registerInputSchema,
  registerUser,
} from "./auth.service.js";

export async function registerHandler(req: Request, res: Response) {
  const parsed = registerInputSchema.parse(req.body);
  const { id, email, createdAt } = await registerUser(parsed);
  res.status(201).json({ id, email, createdAt });
}

export async function loginHandler(req: Request, res: Response) {
  const parsed = loginInputSchema.parse(req.body);
  // CONTINUE HERE FOR THIS FILE (after finishing loginUser in service)
}

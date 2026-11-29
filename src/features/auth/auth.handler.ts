import type { Request, Response } from "express";
import { registerInputSchema, registerUser } from "./auth.service.js";

export async function registerHandler(req: Request, res: Response) {
  const parsed = registerInputSchema.parse(req.body);
  const { id, email, createdAt } = await registerUser(parsed);
  res.status(201).json({ id, email, createdAt });
}

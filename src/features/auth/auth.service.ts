import * as z from "zod";
import {
  hashPassword,
  normalizePassword,
  passwordSchema,
} from "./auth.password.js";
import { createUserIfEmailFree } from "./auth.queries.js";
import { AppError } from "../../lib/errors.js";
import { emailSchema, normalizeEmail } from "./auth.email.js";

export async function registerUser(input: RegisterInput) {
  // Schema trims + lowercases, so parse first then normalize. Lowercasing after normalization can leave it unnormalized
  const parsedInput = registerSchema.parse({
    email: input.email,
    password: input.password,
  });
  const normalizedEmail = normalizeEmail(parsedInput.email);
  const normalizedPassword = normalizePassword(parsedInput.password);

  const hashedPassword = await hashPassword(normalizedPassword);

  const newUser = await createUserIfEmailFree(normalizedEmail, hashedPassword);
  if (!newUser) {
    throw new AppError("conflict", "Email already in-use");
  }

  const { id, email, createdAt } = newUser;
  return { id, email, createdAt };
}

export const registerInputSchema = z.object({
  email: z.string(),
  password: z.string(),
});
export type RegisterInput = z.infer<typeof registerInputSchema>;

const registerSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
});

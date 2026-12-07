import * as z from "zod";
import {
  DUMMY_HASH,
  hashPassword,
  normalizePassword,
  PASSWORD_MAX_LENGTH,
  passwordSchema,
  verifyPassword,
} from "./auth.password.js";
import { createUserIfEmailFree, getUserByEmail } from "./auth.queries.js";
import { AppError } from "../../lib/errors.js";
import { emailSchema, normalizeEmail } from "./auth.email.js";
import { createAccessToken, createRefreshToken } from "./auth.tokens.js";

export async function registerUser(input: RegisterInput) {
  // Schema trims + lowercases, so parse first then normalize. Lowercasing after normalization can leave it unnormalized
  const parsedInput = registerSchema.parse(input);
  const normalizedEmail = normalizeEmail(parsedInput.email);
  const normalizedPassword = normalizePassword(parsedInput.password);

  const passwordHash = await hashPassword(normalizedPassword);

  const newUser = await createUserIfEmailFree(normalizedEmail, passwordHash);
  if (!newUser) {
    throw new AppError("conflict", "Email already in-use");
  }

  const { id, email, createdAt } = newUser;
  return { id, email, createdAt };
}

export async function loginUser(input: LoginInput) {
  // Schema trims + lowercases, so parse first then normalize. Lowercasing after normalization can leave it unnormalized
  const parsedInput = loginSchema.parse(input);
  const normalizedEmail = normalizeEmail(parsedInput.email);
  const normalizedPassword = normalizePassword(parsedInput.password);

  const user = await getUserByEmail(normalizedEmail);
  const isPasswordMatch = await verifyPassword(
    normalizedPassword,
    user?.passwordHash ?? DUMMY_HASH,
  );
  if (!user || !isPasswordMatch) {
    throw new AppError("unauthorized", "Invalid email or password");
  }

  // CONTINUE HERE, create tokens and shit
  createAccessToken(user.id);

  createRefreshToken();
  // hashRefreshToken(); // or rename?
}
// console.log(createRefreshToken());

export const registerInputSchema = z.object({
  email: z.string(),
  password: z.string(),
});
export type RegisterInput = z.infer<typeof registerInputSchema>;

export const loginInputSchema = z.object({
  email: z.string(),
  password: z.string(),
});
export type LoginInput = z.infer<typeof loginInputSchema>;

const registerSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
});

const loginSchema = z.object({
  email: emailSchema,
  password: z
    .string()
    .min(1)
    .max(PASSWORD_MAX_LENGTH, {
      error: `Password must be at most ${PASSWORD_MAX_LENGTH} characters`,
    }),
});

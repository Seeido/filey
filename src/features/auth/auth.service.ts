import * as z from "zod";
import {
  DUMMY_PASSWORD_HASH,
  hashPassword,
  normalizePassword,
  PASSWORD_MAX_LENGTH,
  passwordSchema,
  verifyPassword,
} from "./auth.password.js";
import {
  createUserIfEmailFree,
  getUserByEmail,
  insertRefreshToken,
} from "./auth.queries.js";
import { AppError } from "../../lib/errors.js";
import { emailSchema, normalizeEmail } from "./auth.email.js";
import {
  createAccessToken,
  createRefreshToken,
  hashRefreshToken,
} from "./auth.tokens.js";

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
  const passwordMatches = await verifyPassword(
    user?.passwordHash ?? DUMMY_PASSWORD_HASH,
    normalizedPassword,
  );

  if (!user || !passwordMatches) {
    throw new AppError("unauthorized", "Invalid email or password");
  }

  const { token: accessToken, expiresIn } = createAccessToken(user.id);
  const { token: refreshToken, familyId, expiresAt } = createRefreshToken();
  const refreshTokenHash = hashRefreshToken(refreshToken);

  await insertRefreshToken({
    userId: user.id,
    familyId,
    tokenHash: refreshTokenHash,
    expiresAt,
  });

  return {
    userId: user.id,
    accessToken,
    tokenType: "Bearer",
    expiresIn,
    refreshToken,
  };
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

export const loginInputSchema = z.object({
  email: z.string(),
  password: z.string(),
});
export type LoginInput = z.infer<typeof loginInputSchema>;

const loginSchema = z.object({
  email: emailSchema,
  // Cap length so huge inputs can't be used as DoS attack
  password: z
    .string()
    .min(1, {
      error: "Please enter a password to login",
    })
    .max(PASSWORD_MAX_LENGTH, {
      error: `Password must be at most ${PASSWORD_MAX_LENGTH.toLocaleString("en-US")} characters`,
    }),
});

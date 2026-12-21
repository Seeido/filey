import * as z from "zod";
import * as argon2 from "argon2";

export const PASSWORD_MAX_LENGTH = 1000;
export const DUMMY_PASSWORD_HASH = await argon2.hash("dummy-password");

export async function hashPassword(password: string) {
  return await argon2.hash(password);
}

// Simple function but gives us a single source of truth
export function normalizePassword(password: string) {
  return password.normalize();
}

export async function verifyPassword(passwordHash: string, password: string) {
  return await argon2.verify(passwordHash, password);
}

export const passwordSchema = z
  .string()
  // Zod's min and max count in Unicode code points
  .min(8, { error: "Password must be at least 8 characters" })
  .max(PASSWORD_MAX_LENGTH, {
    error: `Password must be at most ${PASSWORD_MAX_LENGTH.toLocaleString("en-US")} characters`,
  });

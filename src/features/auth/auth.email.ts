import * as z from "zod";

// Doesn't do much right now really
export function normalizeEmail(email: string) {
  return email.normalize();
}

// Must change the loginSchema if this ever gets update
export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, { error: "Emails must be at most 254 characters long" })
  .pipe(z.email({ error: "Please enter a valid email address" }));

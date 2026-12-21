import { eq } from "drizzle-orm";
import { db } from "../../db/index.js";
import { refreshTokens, users } from "../../db/schema.js";

export async function createUserIfEmailFree(
  email: string,
  passwordHash: string,
) {
  const [result] = await db
    .insert(users)
    .values({ email, passwordHash })
    .onConflictDoNothing({ target: users.email })
    .returning({
      id: users.id,
      email: users.email,
      createdAt: users.createdAt,
    });
  return result;
}

export async function getUserByEmail(email: string) {
  const [result] = await db.select().from(users).where(eq(users.email, email));
  return result;
}

export async function insertRefreshToken(input: InsertRefreshTokenInput) {
  return db.insert(refreshTokens).values(input);
}

type InsertRefreshTokenInput = Pick<
  typeof refreshTokens.$inferInsert,
  "userId" | "familyId" | "tokenHash" | "expiresAt"
>;

export async function findRefreshTokenByHash(tokenHash: Buffer) {
  const [result] = await db
    .select()
    .from(refreshTokens)
    .where(eq(refreshTokens.tokenHash, tokenHash));
  return result;
}

import { db } from "../../db/index.js";
import { users } from "../../db/schema.js";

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

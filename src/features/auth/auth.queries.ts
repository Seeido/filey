import { db } from "../../db/index.js";
import { users } from "../../db/schema.js";

export async function createUserIfEmailFree(
  email: string,
  hashedPassword: string,
) {
  const [result] = await db
    .insert(users)
    .values({ email, hashedPassword })
    .onConflictDoNothing({ target: users.email })
    .returning({
      id: users.id,
      email: users.email,
      createdAt: users.createdAt,
    });
  return result;
}

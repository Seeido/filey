import { sql } from "drizzle-orm";
import {
  check,
  customType,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

const citext = customType<{ data: string }>({
  dataType() {
    return "citext";
  },
});

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
    email: citext("email").notNull().unique(),
    hashedPassword: text("hashed_password").notNull(),
  },
  (table) => [
    check("email_length_check", sql`char_length(${table.email}) < 255`),
  ],
);

import { boolean, pgTable, text, uuid } from "drizzle-orm/pg-core";

// A local Auth stand-in. Only the fake provider reads or writes this table.
export const fakeAuthUsers = pgTable("fake_auth_users", {
  id: uuid().primaryKey().defaultRandom(),
  email: text().notNull().unique(),
  salt: text().notNull(),
  passwordDigest: text("password_digest").notNull(),
  confirmed: boolean().notNull().default(false),
  confirmKey: text("confirm_key"),
  resetKey: text("reset_key"),
}).enableRLS();

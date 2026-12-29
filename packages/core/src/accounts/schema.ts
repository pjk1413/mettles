import { index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import type { LinkPurpose } from "./types";

const time = (name: string) => timestamp(name, { withTimezone: true });

export const users = pgTable("users", {
  id: uuid().primaryKey().defaultRandom(),
  authId: uuid("auth_id").notNull().unique(),
  email: text().notNull().unique(),
  confirmedAt: time("confirmed_at"),
}).enableRLS();

export const sessions = pgTable("sessions", {
  keyHash: text("key_hash").primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: time("expires_at").notNull(),
}, table => [index("sessions_user").on(table.userId)]).enableRLS();

export const emailLinks = pgTable("email_links", {
  keyHash: text("key_hash").primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  purpose: text().$type<LinkPurpose>().notNull(),
  providerToken: text("provider_token"),
  expiresAt: time("expires_at").notNull(),
  usedAt: time("used_at"),
}, table => [index("email_links_user").on(table.userId)]).enableRLS();

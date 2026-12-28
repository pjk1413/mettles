import { boolean, integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";

export const rateLimits = pgTable("rate_limits", {
  key: text().primaryKey(),
  count: integer().notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
}).enableRLS();

export const switches = pgTable("switches", {
  name: text().primaryKey(),
  enabled: boolean().notNull(),
}).enableRLS();

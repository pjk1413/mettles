import { integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";

export const supportMessages = pgTable("support_messages", {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  email: text().notNull(),
  message: text().notNull(),
  sentAt: timestamp("sent_at", { withTimezone: true }).notNull(),
}).enableRLS();

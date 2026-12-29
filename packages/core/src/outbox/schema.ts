import { index, integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";

const time = (name: string) => timestamp(name, { withTimezone: true });

export const messages = pgTable("messages", {
  key: text().primaryKey(),
  kind: text().notNull(),
  destination: text().notNull(),
  payload: text(),
  tries: integer().notNull().default(0),
  createdAt: time("created_at").notNull(),
  nextAt: time("next_at").notNull(),
  leaseUntil: time("lease_until"),
  sentAt: time("sent_at"),
  expiredAt: time("expired_at"),
}, table => [
  index("messages_next_at").on(table.nextAt),
  index("messages_kind_destination").on(table.kind, table.destination, table.createdAt),
]).enableRLS();

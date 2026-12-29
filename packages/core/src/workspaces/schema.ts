import { pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { users } from "../accounts/schema";

export const workspaces = pgTable("workspaces", {
  id: uuid().primaryKey().defaultRandom(),
  ownerId: uuid("owner_id").notNull().unique().references(() => users.id, { onDelete: "cascade" }),
  name: text().notNull().default("Your workspace"),
  timeZone: text("time_zone").notNull().default("UTC"),
  paymentCustomerId: text("payment_customer_id").unique(),
  checkoutId: text("checkout_id"),
  historyTrimmedAt: timestamp("history_trimmed_at", { withTimezone: true }),
}).enableRLS();

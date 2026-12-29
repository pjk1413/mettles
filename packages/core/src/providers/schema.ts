import { boolean, integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import type { ProviderPlan } from "./payment-types";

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

// The fake billing provider owns this table and never calls Stripe.
export const fakeCheckouts = pgTable("fake_checkouts", {
  id: uuid().primaryKey().defaultRandom(),
  workspaceId: uuid("workspace_id").notNull(),
  customerId: text("customer_id").notNull(),
  plan: text().$type<ProviderPlan>().notNull(),
  amountCents: integer("amount_cents").notNull(),
  state: text().$type<"open" | "expired" | "paid">().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  paidAt: timestamp("paid_at", { withTimezone: true }),
  periodEnd: timestamp("period_end", { withTimezone: true }),
  cancelAtPeriodEnd: boolean("cancel_at_period_end").notNull().default(false),
  switchedToSolo: boolean("switched_to_solo").notNull().default(false),
}).enableRLS();

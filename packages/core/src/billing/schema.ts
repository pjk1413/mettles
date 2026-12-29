import { boolean, integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { workspaces } from "../workspaces/schema";
import type { AccessStatus, PaidPlan } from "./types";

const time = (name: string) => timestamp(name, { withTimezone: true });

export const subscriptions = pgTable("subscriptions", {
  workspaceId: uuid("workspace_id").primaryKey().references(() => workspaces.id, { onDelete: "cascade" }),
  providerId: text("provider_id").notNull().unique(),
  providerCreatedAt: time("provider_created_at").notNull(),
  plan: text().$type<PaidPlan>().notNull(),
  status: text().$type<AccessStatus>().notNull(),
  periodEnd: time("period_end"),
  cancelAtPeriodEnd: boolean("cancel_at_period_end").notNull().default(false),
  paidThrough: time("paid_through"),
  graceUntil: time("grace_until"),
  cardLast4: text("card_last4"),
  paidCents: integer("paid_cents"),
  failureInvoiceId: text("failure_invoice_id"),
}).enableRLS();

export const billingEvents = pgTable("billing_events", {
  id: text().primaryKey(),
  workspaceId: uuid("workspace_id").references(() => workspaces.id, { onDelete: "cascade" }),
  receivedAt: time("received_at").notNull(),
}).enableRLS();

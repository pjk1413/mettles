import { index, integer, jsonb, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { messages } from "../outbox/schema";
import { changes, issues } from "../watching/schema";
import { workspaces } from "../workspaces/schema";
import type { AlertKind, AlertLinkPurpose } from "./types";

const time = (name: string) => timestamp(name, { withTimezone: true });
const workspaceId = () => uuid("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" });
const recipientId = () => uuid("recipient_id").notNull().references(() => alertRecipients.id, { onDelete: "cascade" });

export const alertSettings = pgTable("alert_settings", {
  workspaceId: uuid("workspace_id").primaryKey().references(() => workspaces.id, { onDelete: "cascade" }),
  disabled: jsonb().$type<AlertKind[]>().notNull().default(["security"]),
  quietStart: integer("quiet_start"),
  quietEnd: integer("quiet_end"),
}).enableRLS();

export const alertRecipients = pgTable("alert_recipients", {
  id: uuid().primaryKey().defaultRandom(),
  workspaceId: workspaceId(),
  address: text().notNull(),
  addedAt: time("added_at").notNull(),
  confirmedAt: time("confirmed_at"),
}, table => [unique("alert_recipient_address").on(table.workspaceId, table.address)]).enableRLS();

export const alertLinks = pgTable("alert_links", {
  hash: text().primaryKey(),
  workspaceId: workspaceId(),
  recipientId: recipientId(),
  issueId: uuid("issue_id").references(() => issues.id, { onDelete: "cascade" }),
  purpose: text().$type<AlertLinkPurpose>().notNull(),
  expiresAt: time("expires_at"),
  usedAt: time("used_at"),
}, table => [index("alert_link_expiry").on(table.expiresAt)]).enableRLS();

export const alertDeliveries = pgTable("alert_deliveries", {
  id: uuid().primaryKey().defaultRandom(),
  workspaceId: workspaceId(),
  recipientId: recipientId(),
  changeId: uuid("change_id").notNull().references(() => changes.id, { onDelete: "cascade" }),
  messageKey: text("message_key").references(() => messages.key, { onDelete: "set null" }),
  heldAt: time("held_at"),
  dismissedAt: time("dismissed_at"),
}, table => [
  unique("alert_change_recipient").on(table.changeId, table.recipientId),
  index("alert_delivery_workspace").on(table.workspaceId, table.messageKey),
]).enableRLS();

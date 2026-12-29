import { boolean, index, integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { sites } from "../sites/schema";
import { workspaces } from "../workspaces/schema";
import type { TestStatus } from "./types";

const time = (name: string) => timestamp(name, { withTimezone: true });

export const forms = pgTable("forms", {
  id: uuid().primaryKey().defaultRandom(),
  workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  siteId: uuid("site_id").notNull().references(() => sites.id, { onDelete: "cascade" }),
  name: text().notNull(),
  url: text().notNull(),
  index: integer("form_index").notNull(),
  fingerprint: text().notNull(),
  address: text().notNull().unique(),
  schedule: text().notNull(),
  scheduleZone: text("schedule_zone").notNull(),
  createdAt: time("created_at").notNull(),
  enabledAt: time("enabled_at"),
  pausedAt: time("paused_at"),
  nextAt: time("next_at"),
  nextAttempt: integer("next_attempt").notNull().default(1),
  activeTestId: uuid("active_test_id"),
  lastArrivedAt: time("last_arrived_at"),
  issueAt: time("issue_at"),
  lastManualAt: time("last_manual_at"),
}, table => [
  index("forms_workspace_site").on(table.workspaceId, table.siteId),
  index("forms_next_at").on(table.nextAt),
]).enableRLS();

export const formTests = pgTable("form_tests", {
  id: uuid().primaryKey().defaultRandom(),
  workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  formId: uuid("form_id").notNull().references(() => forms.id, { onDelete: "cascade" }),
  digest: text().notNull().unique(),
  attempt: integer().notNull(),
  status: text().$type<TestStatus>().notNull().default("sending"),
  sentAt: time("sent_at").notNull(),
  deadline: time("deadline").notNull(),
  arrivedAt: time("arrived_at"),
  reason: text(),
}, table => [
  index("form_tests_recent").on(table.formId, table.sentAt),
  index("form_tests_deadline").on(table.deadline),
]).enableRLS();

export const inboundMessages = pgTable("inbound_messages", {
  eventDigest: text("event_digest").primaryKey(),
  testId: uuid("test_id").references(() => formTests.id, { onDelete: "cascade" }),
  receivedAt: time("received_at").notNull(),
  matched: boolean().notNull(),
}, table => [index("inbound_messages_received_at").on(table.receivedAt)]).enableRLS();

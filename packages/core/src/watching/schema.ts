import { sql } from "drizzle-orm";
import { boolean, index, integer, jsonb, pgTable, text, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { linkPages } from "../link-pages/schema";
import { sites } from "../sites/schema";
import { workspaces } from "../workspaces/schema";
import type { ChangeKind, Milestone, MonitorKind, MonitorState, Reading, Signal, Urgency } from "./types";

const time = (name: string) => timestamp(name, { withTimezone: true });
const workspaceId = () => uuid("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" });
const monitorId = () => uuid("monitor_id").notNull().references(() => monitors.id, { onDelete: "cascade" });

export const watchRuns = pgTable("watch_runs", {
  id: uuid().primaryKey().defaultRandom(),
  startedAt: time("started_at").notNull(),
  finishedAt: time("finished_at"),
  state: text().$type<"running" | "ready" | "suspect">().notNull().default("running"),
}, table => [index("watch_run_started").on(table.startedAt)]).enableRLS();

export const monitors = pgTable("monitors", {
  id: uuid().primaryKey().defaultRandom(),
  workspaceId: workspaceId(),
  siteId: uuid("site_id").notNull().references(() => sites.id, { onDelete: "cascade" }),
  kind: text().$type<MonitorKind>().notNull(),
  linkPageId: uuid("link_page_id").references(() => linkPages.id, { onDelete: "cascade" }),
  enabled: boolean().notNull().default(true),
  nextAt: time("next_at").notNull(),
  lastCheckedAt: time("last_checked_at"),
  availabilityVerifiedAt: time("availability_verified_at"),
  lastState: text("last_state").$type<MonitorState>(),
  leaseUntil: time("lease_until"),
  revision: integer().notNull().default(0),
}, table => [
  uniqueIndex("monitor_site_kind").on(table.siteId, table.kind).where(sql`${table.linkPageId} is null`),
  unique("monitor_link_page").on(table.linkPageId),
  index("monitor_due").on(table.nextAt, table.id),
]).enableRLS();

export const observations = pgTable("observations", {
  id: uuid().primaryKey().defaultRandom(),
  workspaceId: workspaceId(),
  monitorId: monitorId(),
  signal: text().$type<Signal>().notNull(),
  value: jsonb().$type<Reading>(),
  firstSeen: time("first_seen").notNull(),
  lastSeen: time("last_seen").notNull(),
}, table => [
  index("observation_latest").on(table.monitorId, table.signal, table.lastSeen),
  index("observation_history").on(table.workspaceId, table.lastSeen),
]).enableRLS();

export const baselines = pgTable("baselines", {
  workspaceId: workspaceId(),
  monitorId: monitorId(),
  signal: text().$type<Signal>().notNull(),
  value: jsonb().$type<Reading>(),
  firstSeen: time("first_seen").notNull(),
  candidate: jsonb().$type<Reading>(),
  candidateAt: time("candidate_at"),
  expectedIssueId: uuid("expected_issue_id"),
}, table => [unique("baseline_monitor_signal").on(table.monitorId, table.signal)]).enableRLS();

export const issues = pgTable("issues", {
  id: uuid().primaryKey().defaultRandom(),
  workspaceId: workspaceId(),
  monitorId: monitorId(),
  signal: text().$type<Signal>().notNull(),
  urgency: text().$type<Urgency>().notNull(),
  before: jsonb().$type<Reading>(),
  after: jsonb().$type<Reading>().notNull(),
  openedAt: time("opened_at").notNull(),
  closedAt: time("closed_at"),
  closedAs: text("closed_as").$type<"expected" | "fixed">(),
  reminders: jsonb().$type<Milestone[]>().notNull().default([]),
}, table => [
  uniqueIndex("one_open_issue").on(table.monitorId, table.signal).where(sql`${table.closedAt} is null`),
  index("issue_history").on(table.workspaceId, table.closedAt),
]).enableRLS();

export const changes = pgTable("changes", {
  id: uuid().primaryKey().defaultRandom(),
  workspaceId: workspaceId(),
  monitorId: monitorId(),
  issueId: uuid("issue_id").references(() => issues.id, { onDelete: "cascade" }),
  runId: uuid("run_id").references(() => watchRuns.id, { onDelete: "set null" }),
  alertsProcessedAt: time("alerts_processed_at"),
  kind: text().$type<ChangeKind>().notNull(),
  before: jsonb().$type<Reading>(),
  after: jsonb().$type<Reading>(),
  urgency: text().$type<Urgency>().notNull(),
  occurredAt: time("occurred_at").notNull(),
  milestone: integer().$type<Milestone>(),
}, table => [index("change_history").on(table.workspaceId, table.occurredAt),
  index("pending_change_alerts").on(table.workspaceId, table.occurredAt).where(sql`${table.alertsProcessedAt} is null`),
  index("change_run").on(table.runId)]).enableRLS();

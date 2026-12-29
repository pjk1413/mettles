import { index, integer, jsonb, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { sites } from "../sites/schema";
import { workspaces } from "../workspaces/schema";
import type { JobSchedule } from "./types";

const time = (name: string) => timestamp(name, { withTimezone: true });

export const jobs = pgTable("jobs", {
  id: uuid().primaryKey().defaultRandom(),
  workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  siteId: uuid("site_id").references(() => sites.id, { onDelete: "set null" }),
  name: text().notNull(),
  schedule: jsonb().$type<JobSchedule>().notNull(),
  grace: integer().notNull(),
  keyDigest: text("key_digest").notNull().unique(),
  keyStart: text("key_start").notNull(),
  createdAt: time("created_at").notNull(),
  alertsPausedAt: time("alerts_paused_at"),
  lastCheckInAt: time("last_check_in_at"),
  nextDueAt: time("next_due_at"),
  scheduledZone: text("scheduled_zone").notNull(),
  lateDueAt: time("late_due_at"),
  rateSince: time("rate_since"),
  rateCount: integer("rate_count").notNull().default(0),
}, table => [
  index("jobs_workspace_site").on(table.workspaceId, table.siteId),
  index("jobs_next_due").on(table.nextDueAt),
]).enableRLS();

export const checkIns = pgTable("check_ins", {
  id: uuid().primaryKey().defaultRandom(),
  jobId: uuid("job_id").notNull().references(() => jobs.id, { onDelete: "cascade" }),
  workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  dueAt: time("due_at"),
  checkedAt: time("checked_at"),
  missedAt: time("missed_at"),
  recordedAt: time("recorded_at").notNull(),
}, table => [
  unique("check_ins_job_due").on(table.jobId, table.dueAt),
  index("check_ins_job_recent").on(table.jobId, table.recordedAt),
]).enableRLS();

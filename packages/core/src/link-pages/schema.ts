import { index, jsonb, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import type { LinkFinding } from "@mettles/checks/links";
import { sites } from "../sites/schema";
import { workspaces } from "../workspaces/schema";
import type { LinkCondition } from "./types";

const time = (name: string) => timestamp(name, { withTimezone: true });
const workspaceId = () => uuid("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" });

export const linkPages = pgTable("link_pages", {
  id: uuid().primaryKey().defaultRandom(),
  workspaceId: workspaceId(),
  siteId: uuid("site_id").notNull().references(() => sites.id, { onDelete: "cascade" }),
  url: text().notNull(),
  urlDigest: text("url_digest").notNull(),
  skip: jsonb().$type<string[]>().notNull().default([]),
  pageTitle: text("page_title"),
  lastCheckedAt: time("last_checked_at"),
  failedAt: time("failed_at"),
}, table => [
  unique("link_page_site_url").on(table.siteId, table.urlDigest),
  index("link_page_workspace").on(table.workspaceId),
]).enableRLS();

export const linkResults = pgTable("link_results", {
  id: uuid().primaryKey().defaultRandom(),
  workspaceId: workspaceId(),
  pageId: uuid("page_id").notNull().references(() => linkPages.id, { onDelete: "cascade" }),
  urlDigest: text("url_digest").notNull(),
  finding: jsonb().$type<LinkFinding>().notNull(),
  baselineDomain: text("baseline_domain"),
  baselineUrl: text("baseline_url"),
  accepted: jsonb().$type<LinkCondition>(),
  candidate: jsonb().$type<LinkCondition>(),
  candidateAt: time("candidate_at"),
  confirmed: jsonb().$type<LinkCondition>(),
  confirmedAt: time("confirmed_at"),
}, table => [unique("link_result_page_url").on(table.pageId, table.urlDigest)]).enableRLS();

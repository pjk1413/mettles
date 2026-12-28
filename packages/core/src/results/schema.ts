import { index, integer, jsonb, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";
import type { PartStatus, PartValue, ResultTool } from "./types";

export const results = pgTable("results", {
  id: uuid().defaultRandom().primaryKey(),
  keyHash: text("key_hash").notNull().unique(),
  domain: text().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
}, table => [index("results_expires_at").on(table.expiresAt)]).enableRLS();

export const resultParts = pgTable("result_parts", {
  resultId: uuid("result_id").notNull().references(() => results.id, { onDelete: "cascade" }),
  tool: text().$type<ResultTool>().notNull(),
  status: text().$type<PartStatus>().notNull().default("waiting"),
  attempts: integer().notNull().default(0),
  leaseRevision: integer("lease_revision").notNull().default(0),
  selector: text(),
  leaseUntil: timestamp("lease_until", { withTimezone: true }),
  value: jsonb().$type<PartValue>(),
}, table => [
  primaryKey({ columns: [table.resultId, table.tool] }),
  index("result_parts_due").on(table.status, table.leaseUntil),
]).enableRLS();

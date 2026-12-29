import { index, integer, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { sites } from "../sites/schema";
import { workspaces } from "../workspaces/schema";
import type { ProofMethod, ProofStatus } from "./types";

const time = (name: string) => timestamp(name, { withTimezone: true });

export const siteProofs = pgTable("site_proofs", {
  id: uuid().primaryKey().defaultRandom(),
  workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  siteId: uuid("site_id").notNull().references(() => sites.id, { onDelete: "cascade" }),
  token: text().notNull().unique(),
  status: text().$type<ProofStatus>().notNull().default("pending"),
  method: text().$type<ProofMethod>(),
  startedAt: time("started_at").notNull(),
  provedAt: time("proved_at"),
  firstMissAt: time("first_miss_at"),
  lastCheckedAt: time("last_checked_at"),
  nextAt: time("next_at"),
  leaseUntil: time("lease_until"),
  revision: integer().notNull().default(0),
}, table => [
  unique("site_proofs_workspace_site").on(table.workspaceId, table.siteId),
  index("site_proofs_next_at").on(table.nextAt),
]).enableRLS();

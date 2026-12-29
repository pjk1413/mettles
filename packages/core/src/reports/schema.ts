import { index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { sites } from "../sites/schema";
import { workspaces } from "../workspaces/schema";
import type { ReportSection } from "./types";

const time = (name: string) => timestamp(name, { withTimezone: true });

export const reports = pgTable("reports", {
  id: uuid().primaryKey().defaultRandom(),
  workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  siteId: uuid("site_id").notNull().references(() => sites.id, { onDelete: "cascade" }),
  sections: text().array().$type<ReportSection[]>().notNull(),
  keyDigest: text("key_digest").notNull().unique(),
  sealedKey: text("sealed_key").notNull(),
  createdAt: time("created_at").notNull(),
  turnedOffAt: time("turned_off_at"),
}, table => [index("reports_workspace_created").on(table.workspaceId, table.createdAt)]).enableRLS();

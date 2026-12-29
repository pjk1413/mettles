import { pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { workspaces } from "../workspaces/schema";

export const sites = pgTable("sites", {
  id: uuid().primaryKey().defaultRandom(),
  workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  domain: text().notNull(),
  pausedAt: timestamp("paused_at", { withTimezone: true }),
  dkimSelector: text("dkim_selector"),
  dkimChangedAt: timestamp("dkim_changed_at", { withTimezone: true }),
  addedAt: timestamp("added_at", { withTimezone: true }),
  manualCheckAt: timestamp("manual_check_at", { withTimezone: true }),
}, table => [unique("sites_workspace_domain_unique").on(table.workspaceId, table.domain)]).enableRLS();

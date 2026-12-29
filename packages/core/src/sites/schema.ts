import { pgTable, text, unique, uuid } from "drizzle-orm/pg-core";
import { workspaces } from "../workspaces/schema";

export const sites = pgTable("sites", {
  id: uuid().primaryKey().defaultRandom(),
  workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  domain: text().notNull(),
}, table => [unique("sites_workspace_domain_unique").on(table.workspaceId, table.domain)]).enableRLS();

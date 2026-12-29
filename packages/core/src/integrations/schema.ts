import { pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { workspaces } from "../workspaces/schema";

const time = (name: string) => timestamp(name, { withTimezone: true });

export const slackStates = pgTable("slack_states", {
  workspaceId: uuid("workspace_id").primaryKey().references(() => workspaces.id, { onDelete: "cascade" }),
  digest: text().notNull(),
  expiresAt: time("expires_at").notNull(),
  usedAt: time("used_at"),
}).enableRLS();

export const slackConnections = pgTable("slack_connections", {
  workspaceId: uuid("workspace_id").primaryKey().references(() => workspaces.id, { onDelete: "cascade" }),
  version: uuid().notNull().defaultRandom().unique(),
  token: text(),
  teamId: text("team_id").notNull(),
  teamName: text("team_name").notNull(),
  channelId: text("channel_id"),
  channelName: text("channel_name"),
  disconnectedAt: time("disconnected_at"),
}).enableRLS();

export const webhookConnections = pgTable("webhook_connections", {
  workspaceId: uuid("workspace_id").primaryKey().references(() => workspaces.id, { onDelete: "cascade" }),
  version: uuid().notNull().defaultRandom().unique(),
  address: text().notNull(),
  secret: text().notNull(),
}).enableRLS();

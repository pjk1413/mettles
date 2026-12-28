import { pgTable, text, timestamp } from "drizzle-orm/pg-core";

// People who asked to hear when paid plans open. One launch email each, then the list is deleted.
// enableRLS() on every table: Supabase's public API then exposes nothing. tests/database.test.ts enforces it.
export const launchList = pgTable("launch_list", {
  email: text("email").primaryKey(),
  sites: text("sites"),
  joinedAt: timestamp("joined_at", { withTimezone: true }).notNull(),
}).enableRLS();

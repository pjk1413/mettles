import { sql } from "drizzle-orm";
import { expect, it } from "vitest";
import { db } from "../packages/core/src/providers/db";

// Supabase publishes the public schema through its own API. Row level security with no policies closes that door.
it("every table has row level security on and no policies", async () => {
  const tables = await db().execute<{ name: string; locked: boolean }>(sql`select c.relname as name, c.relrowsecurity as locked from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind in ('r','p')`);
  const open = tables.filter((table) => !table.locked).map((table) => table.name);
  expect(tables.length).toBeGreaterThan(0);
  expect(open, `Add .enableRLS() to these tables in schema.ts and generate a migration: ${open.join(", ")}`).toEqual([]);
  const policies = await db().execute(sql`select policyname from pg_policies where schemaname = 'public'`);
  expect(policies.length, "Remove the policies. Access is checked in services; the public API must see nothing.").toBe(0);
});

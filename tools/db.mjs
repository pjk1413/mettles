// pnpm db:migrate   apply new migrations to DATABASE_URL
// pnpm db:reset     wipe and rebuild a LOCAL database, then load db/seed.local.sql
// Set DATABASE_URL to TEST_DATABASE_URL to work on the test database.
import { readFileSync } from "node:fs";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { loadEnv } from "./env.mjs";

loadEnv();
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set. Copy .env.example to .env.local.");
const what = process.argv[2];
const sql = postgres(url, { max: 1, onnotice: () => {} });

try {
  if (what === "reset") {
    const host = new URL(url).hostname;
    if (!["localhost", "127.0.0.1", "::1"].includes(host)) {
      throw new Error(`Refusing to reset ${host}. db:reset only runs against a local database.`);
    }
    await sql.unsafe("drop schema if exists public cascade; drop schema if exists drizzle cascade; create schema public;");
  }
  if (what === "reset" || what === "migrate") {
    await migrate(drizzle(sql), { migrationsFolder: "db/migrations" });
  }
  if (what === "reset") {
    await sql.unsafe(readFileSync("db/seed.local.sql", "utf8"));
  }
  if (!["reset", "migrate"].includes(what)) throw new Error("Use: node tools/db.mjs migrate|reset");
  console.log(`db:${what} done`);
} finally {
  await sql.end();
}

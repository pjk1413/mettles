// Prove a consistent snapshot can be read back from a fresh, locally isolated database.
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import assert from "node:assert/strict";
import postgres from "postgres";
import { run, testDatabase } from "./local-ops.mjs";

const url = testDatabase();
const pgBin = run("pg_config", ["--bindir"]);
const pg = (tool, args, env) => run(join(pgBin, tool), args, {
  env: { PATH: process.env.PATH, TZ: "UTC", LC_ALL: "C", ...env },
});
mkdirSync(".cache", { recursive: true });
const root = mkdtempSync(resolve(".cache/rr-"));
const data = join(root, "data");
const dump = join(root, "backup.dump");
let running = false;
const source = postgres(url.href, { max: 1 });
const destinationOptions = { PGHOST: root, PGUSER: "rehearsal", PGDATABASE: "mettles_test" };

async function inventory(sql) {
  await sql`set local time zone 'UTC'`;
  const tables = await sql`
    select schemaname as schema, tablename as name from pg_tables
    where schemaname not in ('pg_catalog', 'information_schema') order by schemaname, tablename
  `;
  const result = {};
  for (const { schema, name } of tables) {
    const hash = createHash("sha256");
    let rows = 0;
    const contents = sql`
      select row_to_json(record)::text as value from ${sql(schema)}.${sql(name)} as record
      order by row_to_json(record)::text collate "C"
    `;
    for await (const batch of contents.cursor(256)) {
      for (const { value } of batch) {
        hash.update(value + "\n");
        rows++;
      }
    }
    result[`${schema}.${name}`] = { rows, digest: hash.digest("hex") };
  }
  return result;
}

try {
  const before = await source.begin("isolation level repeatable read read only", async (sql) => {
    const [{ snapshot }] = await sql`select pg_export_snapshot() as snapshot`;
    pg("pg_dump", ["--format=custom", "--no-password", "--snapshot", snapshot, "--file", dump], {
      PGHOST: url.hostname.replace(/^\[|\]$/g, ""), PGPORT: url.port || "5432", PGDATABASE: "mettles_test",
      PGUSER: decodeURIComponent(url.username), PGPASSWORD: decodeURIComponent(url.password),
    });
    return inventory(sql);
  });
  assert.ok(Object.keys(before).length > 1, "The source test database must already be migrated.");
  pg("initdb", ["-D", data, "-U", "rehearsal", "--encoding=UTF8", "--auth-local=trust", "--auth-host=reject", "--no-instructions"]);
  const logfile = join(root, "postgres.log");
  // pg_ctl changes to the data directory before starting postgres. Use its short relative socket path.
  try {
    pg("pg_ctl", ["start", "-D", data, "-l", logfile, "-o", "-c listen_addresses='' -c unix_socket_directories=..", "-w"]);
  } catch (error) {
    const output = readFileSync(logfile, "utf8").trim();
    throw new Error(output, { cause: error });
  }
  running = true;
  pg("createdb", ["mettles_test"], { ...destinationOptions, PGDATABASE: "postgres" });
  pg("pg_restore", ["--exit-on-error", "--no-owner", "--no-acl", "--dbname=mettles_test", dump], destinationOptions);
  const destination = postgres({ host: root, username: "rehearsal", database: "mettles_test", max: 1 });
  try {
    const after = await destination.begin("read only", inventory);
    assert.deepEqual(after, before, "Restored table contents differ from the source snapshot.");
    const tables = Object.values(after);
    console.log(`Restore matched ${tables.length} tables and ${tables.reduce((count, table) => count + table.rows, 0)} rows.`);
    for (const [name, { rows }] of Object.entries(after)) console.log(`${name}: ${rows}`);
  } finally {
    await destination.end();
  }
} finally {
  await source.end();
  if (running) pg("pg_ctl", ["stop", "-D", data, "-m", "fast", "-w"]);
  rmSync(root, { recursive: true, force: true });
}

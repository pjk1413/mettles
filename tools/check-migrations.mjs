// Migrations are append-only, and a change adds at most 3.
// Compares the working tree with BASE (default: HEAD, or the previous commit in CI via MIGRATION_BASE=HEAD~1).
import { execFileSync } from "node:child_process";

const base = process.env.MIGRATION_BASE ?? "HEAD";
const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
let changes;
try {
  git("rev-parse", "--verify", "--quiet", base);
  changes = git("diff", "--name-status", "--no-renames", base, "--", "db/migrations");
} catch {
  console.log("check:migrations skipped: no git history to compare with.");
  process.exit(0);
}
const untracked = git("ls-files", "--others", "--exclude-standard", "db/migrations").split("\n").filter(Boolean);
const lines = changes.split("\n").filter(Boolean).map((l) => l.split("\t"));
const isSql = (f) => /\/\d{4}_[a-z0-9_]+\.sql$/.test(f);
const edited = lines.filter(([s, f]) => s !== "A" && isSql(f)).map(([, f]) => f);
const added = [...lines.filter(([s, f]) => s === "A" && isSql(f)).map(([, f]) => f), ...untracked.filter(isSql)];
const problems = [];
if (edited.length) problems.push(`These migrations were already committed and must not change: ${edited.join(", ")}. Restore them (git checkout ${base} -- <file>) and put the change in a new migration with pnpm db:generate.`);
if (added.length > 3) problems.push(`${added.length} new migrations in one change. Keep it to 3 or fewer: delete the new ones, adjust the schema, and run pnpm db:generate once.`);
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`check:migrations ok (${added.length} new)`);

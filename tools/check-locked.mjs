// The product rules, the design and what each feature must do belong to Patrick. This notices if any of them changed.
// Patrick, after changing one on purpose: node tools/check-locked.mjs --accept
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
const LOCK = "docs/locked.json";
const hash = (text) => createHash("sha256").update(text).digest("hex").slice(0, 16);
const list = JSON.parse(readFileSync("feature_list.json", "utf8"));
const current = {};
for (const file of ["HARNESS_SPEC.md", ".specify/memory/constitution.md", ...["PRODUCT", "CHECKS", "DESIGN", "SECURITY"].map((n) => `docs/product/${n}.md`), ...readdirSync("design/screens").map((n) => `design/screens/${n}`)]) current[file] = hash(readFileSync(file));
for (const f of list.features) current[f.id] = hash(JSON.stringify([f.title, f.user_visible_behavior, f.verification]));
if (process.argv.includes("--accept")) {
  writeFileSync(LOCK, JSON.stringify(current, null, 1) + "\n");
  console.log(`Recorded ${Object.keys(current).length} locked items.`);
} else {
  const saved = JSON.parse(readFileSync(LOCK, "utf8"));
  const changed = [...new Set([...Object.keys(saved), ...Object.keys(current)])].filter((key) => saved[key] !== current[key]);
  if (changed.length) {
    console.error(`These belong to Patrick and have changed: ${changed.join(", ")}.\nRestore them with git. If a step can't be met as written, write why in progress.md under "Waiting for Patrick" and mark the feature blocked. Do not run --accept yourself.`);
    process.exit(1);
  }
  console.log(`check:locked ok (${Object.keys(current).length} items)`);
}

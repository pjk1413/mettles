import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Structural rules that the linters can't express. Each failure says how to fix it.
const SRC = "packages/core/src";
const ALLOWED = /^(types|config|schema|repo|service|index)(-[a-z]+)?\.ts$|^[a-z-]+\.test\.ts$/;
const domains = readdirSync(SRC).filter((d) => d !== "providers" && statSync(join(SRC, d)).isDirectory());
const lines = (file: string) => readFileSync(file, "utf8").split("\n").length;

describe("domain structure", () => {
  it.each(domains)("%s uses only the standard layer files", (domain) => {
    const files = readdirSync(join(SRC, domain));
    const bad = files.filter((f) => !ALLOWED.test(f));
    expect(bad, `Rename or split these into types, config, schema, repo or service, like service-alerts.ts (see ARCHITECTURE.md): ${bad.join(", ")}`).toEqual([]);
    expect(files, `Add ${domain}/index.ts exporting the service, and ${domain}/service.ts`).toEqual(expect.arrayContaining(["index.ts", "service.ts"]));
    const exports = JSON.parse(readFileSync("packages/core/package.json", "utf8")).exports as Record<string, string>;
    expect(exports[`./${domain}`], `Add "./${domain}": "./src/${domain}/index.ts" to packages/core/package.json exports`).toBe(`./src/${domain}/index.ts`);
  });
});

type Feature = { id: string; status: string; evidence: string[]; notes: string; verification: string[]; blocked_on?: string };
describe("task list", () => {
  const { features } = JSON.parse(readFileSync("feature_list.json", "utf8")) as { features: Feature[] };
  it("every passing feature has short evidence", () => {
    for (const f of features) {
      if (f.status === "passing") expect(f.evidence.length, `Record evidence (commands run and their results) for ${f.id}`).toBeGreaterThan(0);
      if (f.status === "blocked") expect(f.notes.length, `Say in ${f.id}'s notes what blocked it and what was tried`).toBeGreaterThan(0);
      const long = [...f.evidence, f.notes].filter((text) => text.length > 700);
      expect(long.length, `Shorten ${f.id}'s evidence and notes to 700 characters each. Put details in docs/evidence/${f.id}/`).toBe(0);
    }
  });
  it("at most one feature is in progress", () => {
    const active = features.filter((f) => f.status === "in_progress").map((f) => f.id);
    expect(active.length, `Finish or reset one of: ${active.join(", ")}. Work on one feature at a time.`).toBeLessThanOrEqual(1);
  });
  it("every feature has a known status", () => {
    for (const f of features) expect(["not_started", "in_progress", "passing", "blocked"], `${f.id} has an unknown status`).toContain(f.status);
  });
});

// The files read at the start of every session must stay short, or they crowd out the work.
describe("session files stay short", () => {
  it("progress.md", () => expect(lines("progress.md"), "Move all but the last three session entries to docs/history/progress.md").toBeLessThanOrEqual(150));
  it("AGENTS.md", () => expect(lines("AGENTS.md"), "AGENTS.md is a map. Move detail into docs/ and keep Current work to six lines").toBeLessThanOrEqual(110));
});

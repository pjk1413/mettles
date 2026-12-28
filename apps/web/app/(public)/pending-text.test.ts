import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pendingText } from "@mettles/core";
import { expect, it } from "vitest";

function appFiles(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) {
      return ["node_modules", ".next", "dist"].includes(entry.name) ? [] : appFiles(path);
    }
    return /\.(tsx?|json|mdx?)$/.test(entry.name) && !entry.name.includes(".test.") ? [path] : [];
  });
}

it("keeps every bracketed placeholder in the pending text registry", () => {
  const known = new Set(Object.values(pendingText));
  const misplaced = ["apps/web/app", "packages/ui/src"].flatMap(appFiles).flatMap((file) => {
    const matches = readFileSync(file, "utf8").match(/\[[A-Z][A-Z ]*\]/g) ?? [];
    return matches.map((text) => ({ file, text, registered: known.has(text) }));
  });
  const missing = misplaced.filter(({ registered }) => !registered);
  expect(missing, "Add missing placeholder wording to packages/core/src/pending-text.json").toEqual([]);
  expect(misplaced, "Render pending text from the registry instead of duplicating it in the app").toEqual([]);
});

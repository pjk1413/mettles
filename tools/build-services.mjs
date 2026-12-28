// Bundles the worker and the checker into one file each. The checker's bundle must hold no database code.
import { readFileSync } from "node:fs";
import { build } from "esbuild";
for (const app of ["worker", "checker"]) {
  await build({
    entryPoints: [`apps/${app}/src/main.ts`], outfile: `apps/${app}/dist/main.js`, bundle: true, platform: "node", format: "esm", target: "node22", logLevel: "warning",
    banner: { js: 'import { createRequire } from "node:module"; const require = createRequire(import.meta.url);' },
  });
}
if (/drizzle-orm|DATABASE_URL/.test(readFileSync("apps/checker/dist/main.js", "utf8"))) throw new Error("The checker bundle contains database code. Remove the import; the checker must stay isolated.");
console.log("built worker and checker");

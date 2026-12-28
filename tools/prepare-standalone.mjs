// Copies static files into the standalone build and removes any .env files. Settings come from the runtime.
import { cpSync, existsSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
const output = "apps/web/.next/standalone";
cpSync("apps/web/.next/static", `${output}/apps/web/.next/static`, { recursive: true });
if (existsSync("apps/web/public")) cpSync("apps/web/public", `${output}/apps/web/public`, { recursive: true });
(function removeEnv(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (entry.isSymbolicLink() || entry.name === "node_modules") continue;
    const path = join(directory, entry.name);
    if (entry.name.startsWith(".env")) rmSync(path, { force: true });
    else if (entry.isDirectory()) removeEnv(path);
  }
})(output);

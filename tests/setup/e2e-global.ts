import { existsSync } from "node:fs";
import setup from "./global";

export default function e2eSetup(): void {
  for (const file of ["apps/web/.next/BUILD_ID", "apps/worker/dist/main.js", "apps/checker/dist/main.js"]) {
    if (!existsSync(file)) throw new Error(`${file} is missing. Run pnpm build (or pnpm verify) first.`);
  }
  setup();
}

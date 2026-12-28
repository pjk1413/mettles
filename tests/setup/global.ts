import { execFileSync } from "node:child_process";
import { useTestDatabase } from "./test-env";

// Rebuilds the test database once before the tests run.
export default function setup(): void {
  useTestDatabase();
  execFileSync("node", ["tools/db.mjs", "reset"], { stdio: "inherit", env: process.env });
}

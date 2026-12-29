import { spawnSync } from "node:child_process";
import { loadEnv } from "./env.mjs";

export function testDatabase() {
  loadEnv();
  const url = new URL(process.env.TEST_DATABASE_URL ?? "about:blank");
  if (!["postgres:", "postgresql:"].includes(url.protocol) ||
    !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) ||
    url.pathname !== "/mettles_test" || url.search || url.hash) {
    throw new Error("Set TEST_DATABASE_URL to the local mettles_test database.");
  }
  return url;
}

export function run(command, args, options = {}) {
  const result = spawnSync(command, args, { encoding: "utf8", ...options });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} failed (status ${result.status}): ${result.stderr ?? result.signal ?? ""}`);
  return result.stdout?.trim();
}

import { defineConfig, devices } from "@playwright/test";
import { loadEnv } from "./tools/env.mjs";

// Browser tests against production builds with fake services. Run `pnpm build` first (pnpm verify does).
loadEnv();
const env = {
  DATABASE_URL: process.env.TEST_DATABASE_URL ?? "", FAKE_SERVICES: "1", NODE_ENV: "test",
  WEB_URL: "http://localhost:4410", CHECKER_URL: "http://localhost:4412",
  CHECKER_TOKEN: "test-checker-token-at-least-32-characters", TASKS_TOKEN: "test-tasks-token-at-least-32-characters-ok",
};
const launchOptions = { executablePath: process.env.PW_CHROMIUM_PATH || undefined };
const server = (command: string, port: number, path: string) => ({ command, env: { ...env, PORT: String(port) }, url: `http://localhost:${port}${path}`, timeout: 60_000, reuseExistingServer: false });

export default defineConfig({
  testDir: "tests/e2e",
  globalSetup: "tests/setup/e2e-global.ts",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"]],
  use: { baseURL: "http://localhost:4410", trace: "retain-on-failure", launchOptions },
  projects: [
    { name: "phone", use: { ...devices["Pixel 7"], viewport: { width: 390, height: 844 }, launchOptions } },
    { name: "desktop", use: { viewport: { width: 1280, height: 900 }, launchOptions } },
  ],
  webServer: [
    server("pnpm exec tsx tools/fake-checker.ts --control", 4412, "/health"),
    server("node apps/worker/dist/main.js", 4411, "/health"),
    // next start keeps NODE_ENV=test, so the fakes are allowed. verify-startup covers the standalone build.
    server("pnpm --filter @mettles/web start", 4410, "/api/health"),
  ],
});

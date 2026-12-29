import { mkdirSync, mkdtempSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig, devices } from "@playwright/test";
import { loadEnv } from "./tools/env.mjs";

// Browser tests against production builds with fake services. Run `pnpm build` first (pnpm verify does).
loadEnv();
mkdirSync(".cache", { recursive: true });
const mailDirectory = process.env.METTLES_E2E_MAIL ?? mkdtempSync(resolve(".cache/e2e-fake-mail-"));
process.env.METTLES_E2E_MAIL = mailDirectory;
const env = {
  DATABASE_URL: process.env.TEST_DATABASE_URL ?? "", FAKE_SERVICES: "1", NODE_ENV: "test",
  WEB_URL: "http://localhost:4410", CHECKER_URL: "http://localhost:4412",
  PAID_SIGNUP: "0", SUPPORT_EMAIL: "support-fixture@example.test", FAKE_MAIL_DIR: mailDirectory,
  RESEND_WEBHOOK_SECRET: "whsec_" + Buffer.from("form-inbound-fixture-key-32bytes!!").toString("base64"),
  INBOUND_DOMAIN: "in.mettles.example",
  SLACK_TEST_URL: "http://127.0.0.1:4413",
  CHECKER_TOKEN: "test-checker-token-at-least-32-characters", TASKS_TOKEN: "test-tasks-token-at-least-32-characters-ok",
};
const launchOptions = { executablePath: process.env.PW_CHROMIUM_PATH || undefined };
const server = (command: string, port: number, path: string, overrides?: Record<string, string>) => ({
  command, env: { ...env, PORT: String(port), ...overrides }, url: `http://localhost:${port}${path}`,
  timeout: 60_000, reuseExistingServer: false,
});

export default defineConfig({
  testDir: "tests",
  testMatch: ["**/e2e/**/*.spec.ts", "**/isolation.test.ts"],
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
    server("pnpm --filter @mettles/web start", 4418, "/api/health", {
      PAID_SIGNUP: "1", WEB_URL: "http://localhost:4418",
    }),
    server("pnpm --filter @mettles/web start", 4419, "/robots.txt", {
      WEB_URL: "http://localhost:4419", DATABASE_URL: "postgres://fixture:fixture@127.0.0.1:1/unavailable",
    }),
  ],
});

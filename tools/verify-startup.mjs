// Each service must refuse to start with missing settings or with development settings in production.
import { spawnSync } from "node:child_process";
import { verifyNetwork } from "./verify-network.mjs";
const good = { DATABASE_URL: "postgres://test:test@127.0.0.1/test", CHECK_STATE_KEY: "z".repeat(40), CHECKER_TOKEN: "x".repeat(40), TASKS_TOKEN: "y".repeat(40), FAKE_SERVICES: "0" };
const cases = [["missing token", { CHECKER_TOKEN: "" }], ["production fakes", { FAKE_SERVICES: "1" }], ["local token", { CHECKER_TOKEN: "local-" + "x".repeat(40) }]];
for (const [app, file] of [["web", "tools/start-web.mjs"], ["worker", "apps/worker/dist/main.js"], ["checker", "apps/checker/dist/main.js"]]) {
  const checks = app === "checker" ? cases : [
    ...cases,
    ["local check-state key", { CHECK_STATE_KEY: "local-" + "z".repeat(40) }],
    ["live-shaped Stripe key with paid signup off", { STRIPE_SECRET_KEY: "sk_live_fixture_only", PAID_SIGNUP: "0" }],
    ["paid signup without a reviewer", { PAID_SIGNUP: "1" }],
  ];
  for (const [name, overrides] of checks) {
    const result = spawnSync(process.execPath, [file], { env: { PATH: process.env.PATH, NODE_ENV: "production", PORT: "4499", ...good, ...overrides }, encoding: "utf8", timeout: 15000 });
    if (result.status !== 1 || !(result.stdout + result.stderr).includes("startup_refused")) throw new Error(`${app} started with ${name}. Its env check must refuse this. Exit: ${result.error ?? result.status}`);
  }
  console.log(`${app}: refuses bad settings`);
}
await verifyNetwork();

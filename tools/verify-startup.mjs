// Execute each built runtime with one bad setting and require a named refusal before serving.
import { spawnSync } from "node:child_process";
import { productionFixture, stripeFixture } from "./production-fixture.mjs";
import { verifyNetwork } from "./verify-network.mjs";
import pendingText from "../packages/core/src/pending-text.json" with { type: "json" };

const absent = (name) => [name, { [name]: undefined }];
const both = [
  absent("CHECKER_TOKEN"),
  ["CHECKER_TOKEN", { CHECKER_TOKEN: "local-" + "c".repeat(40) }],
  ["FAKE_SERVICES", { FAKE_SERVICES: "1" }],
];
const core = [
  ...Object.keys(productionFixture).filter((name) => !["NODE_ENV", "CHECKER_TOKEN", "PAID_SIGNUP", "FAKE_SERVICES"].includes(name)).map(absent),
  ...Object.keys(stripeFixture).map((name) => [name, { ...stripeFixture, [name]: undefined }]),
  ["CHECK_STATE_KEY", { CHECK_STATE_KEY: "local-" + "s".repeat(40) }],
  ["TASKS_TOKEN", { TASKS_TOKEN: "local-" + "t".repeat(40) }],
  ["DATABASE_URL", { DATABASE_URL: "postgres://mettles:mettles@localhost:5432/mettles" }],
  ...["WEB_URL", "CHECKER_URL", "SUPABASE_URL"].map((name) => [name, { [name]: "http://localhost:3100" }]),
  ["TEST_NOW", { TEST_NOW: "2026-01-01T00:00:00Z" }],
  ["FAKE_MAIL_DIR", { FAKE_MAIL_DIR: ".cache/example" }],
  ["SLACK_TEST_URL", { SLACK_TEST_URL: "http://127.0.0.1:4419" }],
  ["STRIPE_SECRET_KEY", { STRIPE_SECRET_KEY: "sk_live_fixture_only" }],
  ["STRIPE_AGENCY_PRICE", { ...stripeFixture, STRIPE_AGENCY_PRICE: stripeFixture.STRIPE_SOLO_PRICE }],
  ["REVIEWED_BY", { ...stripeFixture, PAID_SIGNUP: "1" }],
];
if (Object.values(pendingText).some((value) => /\[[^\]]*\]/u.test(value))) {
  core.push(["pending-text.json", { ...stripeFixture, PAID_SIGNUP: "1", REVIEWED_BY: "fixture-reviewer" }]);
}

for (const [app, file] of [["web", "tools/start-web.mjs"], ["worker", "apps/worker/dist/main.js"], ["checker", "apps/checker/dist/main.js"]]) {
  const checker = app === "checker";
  const checks = checker ? [...both, ["FIXTURE_INTERNET", { FIXTURE_INTERNET: "1" }]] : [...both, ...core];
  const settings = checker ? { NODE_ENV: "production", CHECKER_TOKEN: productionFixture.CHECKER_TOKEN, FAKE_SERVICES: "0" } : productionFixture;
  for (const [name, overrides] of checks) {
    const env = { PATH: process.env.PATH, PORT: "4419", ...settings, ...overrides };
    const result = spawnSync(process.execPath, [file], { env, encoding: "utf8", timeout: 15000 });
    const output = result.stdout + result.stderr;
    if (result.status !== 1 || !output.includes("startup_refused") || !output.includes(name)) {
      throw new Error(`${app} did not refuse ${name} by name. Exit: ${result.error ?? result.status}`);
    }
  }
  console.log(`${app}: ${checks.length} production startup refusals named the setting`);
}
await verifyNetwork();

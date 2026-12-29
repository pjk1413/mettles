// Run controlled behavioral mutations against the fake test harness in a disposable checkout.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { run, testDatabase } from "./local-ops.mjs";

const core = "packages/core/src";
const checks = "packages/checks/src";
const faults = [
  {
    label: "DKIM reports a pass without a selector",
    source: `${checks}/mail/dkim.ts`,
    original: '"not_checked", "dkim_needs_selector"',
    altered: '"pass", "dkim_needs_selector"',
    file: `${checks}/mail/mail.test.ts`,
    test: "does not make a DKIM lookup without a selector",
  },
  {
    label: "A timed-out DKIM lookup is treated as a failure",
    source: `${checks}/mail/dkim.ts`,
    original: '"unknown", "dkim_lookup_unknown"',
    altered: '"problem", "dkim_lookup_unknown"',
    file: `${checks}/mail/mail.test.ts`,
    test: "reports dkim unknown when s1._domainkey.mail.alpha.example TXT returns timeout",
  },
  {
    label: "Link changes can be confirmed before the second-look interval",
    source: `${core}/link-pages/service-results.ts`,
    original: "confirmationMs = 10 * minute",
    altered: "confirmationMs = 0 * minute",
    file: `${core}/link-pages/service.test.ts`,
    test: "needs ten minutes to confirm each problem, groups two pages, and handles each link decision",
  },
  {
    label: "The Solo site cap allows a sixth site",
    source: `${core}/billing/config.ts`,
    original: "sites: 5, pages: 5",
    altered: "sites: 6, pages: 5",
    file: `${core}/sites/service.test.ts`,
    test: "fits a whole batch or none, including when two batches preview the same remaining space",
  },
  {
    label: "Watching remains active at the payment expiry boundary",
    source: `${core}/billing/service-access.ts`,
    original: "ends && ends > at",
    altered: "ends && ends >= at",
    file: `${core}/billing/service.test.ts`,
    test: "keeps watching for three days, emails once, resumes on payment and honors the paid cancellation period",
  },
  {
    label: "The job worker overlooks a due time exactly at the grace boundary",
    source: `${core}/jobs/service-watch.ts`,
    original: "due.getTime() + job.grace * minute <= at.getTime()",
    altered: "due.getTime() + job.grace * minute < at.getTime()",
    file: `${core}/jobs/service.test.ts`,
    test: "waits for a first ping and the grace deadline, queues one alert, and closes on the next check-in",
  },
  {
    label: "The second form attempt runs too early",
    source: `${core}/forms/service-schedule.ts`,
    original: "secondTryAfter = 15 * minute",
    altered: "secondTryAfter = 12 * minute",
    file: `${core}/forms/service.test.ts`,
    test: "retries a rejected submission after 15 minutes and alerts once after two rejections",
  },
  {
    label: "An expected link immediately loses the Undo action",
    source: `${core}/watching/config.ts`,
    original: "undoDuration = 30 * day",
    altered: "undoDuration = 0 * day",
    file: `${core}/link-pages/service.test.ts`,
    test: "undoes a moved link from Recent changes for 30 days without changing another workspace",
  },
  {
    label: "A failed email is retried before the first backoff finishes",
    source: `${core}/outbox/service.ts`,
    original: "60_000 * 2 ** (tries - 1)",
    altered: "30_000 * 2 ** (tries - 1)",
    file: `${core}/outbox/service.test.ts`,
    test: "leases one message across workers, retries with increasing waits, and never resends the same key",
  },
  {
    label: "The public domain check limit admits a thirty-first check",
    source: `${core}/limits/service.ts`,
    original: "duration: 60 * minute, cap: 30",
    altered: "duration: 60 * minute, cap: 31",
    file: `${core}/limits/service.test.ts`,
    test: "admits 30 domain checks per hour across visitors",
  },
];

const database = testDatabase().href;
const env = { PATH: process.env.PATH, FAKE_SERVICES: "1", PAID_SIGNUP: "0", NODE_ENV: "test", TEST_DATABASE_URL: database, DATABASE_URL: database };
mkdirSync(".cache", { recursive: true });
const directory = mkdtempSync(resolve(".cache/planted-faults-"));
const report = join(directory, "mutation-result.json");

function check(fault, expected) {
  rmSync(report, { force: true });
  const pattern = `^${fault.test.replace(/[.*+?^$${}()|[\]\\]/g, "\\$&")}$`;
  const outcome = spawnSync("pnpm", [
    "exec", "vitest", "run", fault.file, "--testNamePattern", pattern, "--reporter=json", "--outputFile", report,
  ], { cwd: directory, env, encoding: "utf8", timeout: 90_000 });
  if (outcome.error) throw outcome.error;
  let assertions;
  try {
    const output = JSON.parse(readFileSync(report, "utf8"));
    assertions = output.testResults.flatMap(file => file.assertionResults).filter(test => !["pending", "skipped"].includes(test.status));
  } catch {
    throw new Error(`No test report for "${fault.label}". ${outcome.stdout}\n${outcome.stderr}`);
  }
  assert.equal(assertions.length, 1, `Expected exactly one selected test for "${fault.label}".`);
  assert.equal(assertions[0].fullName, fault.test);
  assert.equal(outcome.status, expected === "passed" ? 0 : 1, `Process status for "${fault.label}".`);
  assert.equal(assertions[0].status, expected, `Unexpected result for "${fault.label}".`);
  if (expected === "failed") {
    assert.match(assertions[0].failureMessages.join(" "), /AssertionError|expect\(|promise resolved .* instead of rejecting/iu,
      "A planted fault must fail an assertion.");
  }
}

try {
  for (const path of run("git", ["ls-files", "-z"]).split("\0").filter(Boolean)) {
    const copy = join(directory, path);
    mkdirSync(dirname(copy), { recursive: true });
    copyFileSync(path, copy);
  }
  copyFileSync(".env.example", join(directory, ".env.local"));
  run("pnpm", ["install", "--offline", "--frozen-lockfile"], { cwd: directory, env });
  for (const [index, fault] of faults.entries()) {
    const path = join(directory, fault.source);
    const clean = readFileSync(path, "utf8");
    assert.equal(clean.split(fault.original).length, 2, `Source must match exactly once for "${fault.label}".`);
    check(fault, "passed");
    try {
      writeFileSync(path, clean.replace(fault.original, fault.altered));
      check(fault, "failed");
      console.log(`${index + 1}. Caught: ${fault.label}`);
    } finally {
      writeFileSync(path, clean);
    }
  }
  console.log(`Caught all ${faults.length} planted faults with their named tests.`);
} finally {
  rmSync(directory, { recursive: true, force: true });
}

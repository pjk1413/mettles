// Build the previous release in a scratch folder and run it against the latest local migrations.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { setTimeout } from "node:timers/promises";
import { run, testDatabase } from "./local-ops.mjs";
import { productionFixture } from "./production-fixture.mjs";

const database = testDatabase();
const requested = process.argv[2] ?? run("git", ["log", "-1", "--grep", "^F23:", "--format=%H"]);
const release = run("git", ["rev-parse", "--verify", "--end-of-options", `${requested}^{commit}`]);
const migrated = run(process.execPath, ["tools/db.mjs", "migrate"], {
  env: { PATH: process.env.PATH, DATABASE_URL: database.href },
});
console.log(migrated);
mkdirSync(".cache", { recursive: true });
const directory = mkdtempSync(resolve(".cache/rollback-"));
const archive = join(directory, "source.tar");
const processes = [];
const settings = { PATH: process.env.PATH, ...productionFixture, DATABASE_URL: database.href };

function start(args, port, env) {
  const processHandle = spawn(process.execPath, args, {
    cwd: directory, env: { ...env, PORT: String(port) }, stdio: ["ignore", "inherit", "inherit"],
  });
  processes.push({ processHandle, exited: once(processHandle, "exit") });
  return processHandle;
}

async function healthy(handle, url) {
  for (let attempt = 0; attempt < 60; attempt++) {
    assert.equal(handle.exitCode, null, `Previous release exited while waiting for ${url}`);
    const response = await fetch(url, { signal: AbortSignal.timeout(1000) }).catch(() => null);
    if (response?.ok && (await response.json()).ok === true) return;
    await setTimeout(500);
  }
  throw new Error(`Previous release failed health check at ${url}`);
}

try {
  run("git", ["archive", "--output", archive, release]);
  run("tar", ["-xf", archive, "-C", directory]);
  const buildEnv = { PATH: process.env.PATH, NODE_ENV: "test", FAKE_SERVICES: "1", DATABASE_URL: database.href };
  run("pnpm", ["install", "--prod=false", "--frozen-lockfile"], { cwd: directory, env: buildEnv, stdio: "inherit" });
  run("pnpm", ["build"], { cwd: directory, env: buildEnv, stdio: "inherit" });
  const web = start(["tools/start-web.mjs"], 4417, settings);
  const worker = start(["apps/worker/dist/main.js"], 4418, settings);
  const noResolvers = "data:text/javascript,import{setServers}from'node:dns';setServers([])";
  const checker = start(["--import", noResolvers, "apps/checker/dist/main.js"], 4419, {
    PATH: settings.PATH, NODE_ENV: "production", CHECKER_TOKEN: settings.CHECKER_TOKEN, FAKE_SERVICES: "0",
  });
  await Promise.all([
    healthy(web, "http://127.0.0.1:4417/api/health"),
    healthy(worker, "http://127.0.0.1:4418/health"),
    healthy(checker, "http://127.0.0.1:4419/health"),
  ]);
  const landing = await fetch("http://127.0.0.1:4417/", { signal: AbortSignal.timeout(5000) });
  assert.equal(landing.status, 200);
  const title = (await landing.text()).match(/<title>([^<]+)<\/title>/u)?.[1];
  assert.equal(title, "Free website checks | Mettles");
  const result = await fetch("http://127.0.0.1:4417/api/checks", {
    method: "POST",
    headers: { "content-type": "application/json", origin: settings.WEB_URL },
    body: JSON.stringify({ domain: "rollback.example" }),
    signal: AbortSignal.timeout(5000),
  });
  assert.equal(result.status, 201);
  assert.match((await result.json()).href, /^\/r\//u);
  console.log(`Previous release ${release.slice(0, 12)} served all 3 health checks, the homepage and a database write after the latest migrations.`);
} finally {
  for (const { processHandle } of processes) processHandle.kill();
  await Promise.all(processes.map(({ exited }) => exited));
  rmSync(directory, { recursive: true, force: true });
}

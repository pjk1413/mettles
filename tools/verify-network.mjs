import { spawn } from "node:child_process";
import { once } from "node:events";
import assert from "node:assert/strict";

/** Exercise the production bundle without permitting this test to query any DNS server. */
export async function verifyNetwork() {
  const port = 4419;
  const token = "x".repeat(40);
  const noResolvers = "data:text/javascript,import{setServers}from'node:dns';setServers([])";
  const checker = spawn(process.execPath, ["--import", noResolvers, "apps/checker/dist/main.js"], {
    env: { PATH: process.env.PATH, NODE_ENV: "production", PORT: String(port), CHECKER_TOKEN: token, FAKE_SERVICES: "0" },
    stdio: ["ignore", "pipe", "inherit"],
  });
  const exited = once(checker, "exit");
  const deadline = AbortSignal.timeout(5000);
  try {
    const [started] = await Promise.race([
      once(checker.stdout, "data", { signal: deadline }),
      exited.then(([code]) => { throw new Error(`Production checker exited with ${code}.`); }),
    ]);
    assert.match(String(started), /"event":"checker_started"/);
    const response = await fetch(`http://127.0.0.1:${port}/run/network`, {
      method: "POST",
      headers: { "x-checker-token": token, "content-type": "application/json" },
      body: JSON.stringify({ url: "http://alpha.example/" }),
      signal: deadline,
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { status: "unknown", reason: "refused" });
    console.log("checker: production build refuses fixture addresses");
  } finally {
    checker.kill();
    await exited;
  }
}

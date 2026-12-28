import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, expect, it } from "vitest";
import { fixtureInternet } from "../../../tests/fixtures/internet";
import { readEnv } from "./env";
import { checkerServer } from "./server";

const token = "test-checker-token-that-is-long-enough";
const server = checkerServer({ CHECKER_TOKEN: token });
let base = "";
beforeAll(() => new Promise<void>((done) => server.listen(0, "127.0.0.1", () => { base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`; done(); })));
afterAll(() => new Promise((done) => server.close(done)));

it("is healthy without a token, and refuses everything else", async () => {
  expect((await fetch(`${base}/health`)).status).toBe(200);
  expect((await fetch(`${base}/run`, { method: "POST" })).status).toBe(401);
  expect((await fetch(`${base}/run`, { method: "POST", headers: { "x-checker-token": token } })).status).toBe(404);
});

it("refuses development settings in production", () => {
  expect(() => readEnv({ NODE_ENV: "production", CHECKER_TOKEN: token, FAKE_SERVICES: "1" })).toThrow("not allowed in production");
  expect(() => readEnv({ NODE_ENV: "production", CHECKER_TOKEN: "local-checker-token-at-least-32-characters" })).toThrow("local value");
});

it("validates the network route's body before calling the client", async () => {
  const run = (body: unknown) => fetch(`${base}/run/network`, {
    method: "POST", headers: { "x-checker-token": token }, body: JSON.stringify(body),
  });
  expect((await run({ url: 123 })).status).toBe(400);
  expect(await (await run({ url: "http://alpha.example" })).json()).toEqual({ status: "unknown", reason: "refused" });
});

it("reports transport reachability without turning an HTTP error into a passing finding", async () => {
  const fixture = await fixtureInternet();
  const alpha = "alpha.example";
  const checker = checkerServer({ CHECKER_TOKEN: token, FAKE_SERVICES: "1" }, fixture.options);
  checker.listen(4418, "127.0.0.1");
  await once(checker, "listening");
  try {
    fixture.web(alpha, "/offline", { status: 503 });
    const response = await fetch("http://127.0.0.1:4418/run/network", {
      method: "POST",
      headers: { "x-checker-token": token, "content-type": "application/json" },
      body: JSON.stringify({ url: `http://${alpha}/offline` }),
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "reachable", httpStatus: 503 });
    expect(fixture.webCalls).toMatchObject([{ host: alpha, path: "/offline", method: "HEAD" }]);
  } finally {
    checker.closeAllConnections();
    await new Promise<void>(resolve => checker.close(() => resolve()));
    await fixture.close();
  }
});

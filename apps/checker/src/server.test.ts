import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, expect, it } from "vitest";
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

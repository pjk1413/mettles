import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, expect, it } from "vitest";
import { workerServer } from "./server";

const token = "test-tasks-token-that-is-long-enough-yes";
let ticks = 0;
const server = workerServer(token, async () => ({ ticks: ++ticks }));
let base = "";
beforeAll(() => new Promise<void>((done) => server.listen(0, "127.0.0.1", () => { base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`; done(); })));
afterAll(() => new Promise((done) => server.close(done)));

it("runs a tick only for the scheduler", async () => {
  expect(await (await fetch(`${base}/health`)).json()).toEqual({ ok: true });
  expect((await fetch(`${base}/tick`, { method: "POST" })).status).toBe(401);
  expect(ticks).toBe(0);
  const response = await fetch(`${base}/tick`, { method: "POST", headers: { "x-tasks-token": token } });
  expect(await response.json()).toEqual({ done: { ticks: 1 } });
});

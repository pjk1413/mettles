import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { db, resetClock, setClock } from "../providers";
import { callChecker } from "../providers/checker";
import { setFreeChecksEnabled } from "../limits";
import { resultParts, results } from "./schema";
import { lookupResult, purgeResults, runResultPart, runWaitingResults, startResult } from "./index";
import { lifetime } from "./service-key";

vi.mock("../providers/checker", () => ({ callChecker: vi.fn() }));

const alpha = "alpha.example";
const at = new Date("2031-04-01T10:00:00Z").getTime();
const output = { findings: [] };
const run = vi.mocked(callChecker);

beforeEach(async () => {
  setClock(() => new Date(at));
  run.mockReset();
  await db().delete(results);
});

afterEach(async () => {
  resetClock();
  await setFreeChecksEnabled(true);
});

async function resultKey(domain: string) {
  const started = await startResult(domain, "192.0.2.20");
  if (started.state !== "started") throw new Error("Expected a new result.");
  return started.key;
}

it("stores only a key hash and claims a part once across concurrent calls", async () => {
  const key = await resultKey(alpha);
  run.mockResolvedValue(output);
  await Promise.all([runResultPart(key, "mail"), runResultPart(key, "mail"), runResultPart(key, "mail")]);
  expect(run).toHaveBeenCalledOnce();
  expect(run).toHaveBeenCalledWith("mail", alpha, undefined);
  const [row] = await db().select().from(results).where(eq(results.domain, alpha));
  expect(row?.keyHash).toMatch(/^[0-9a-f]{64}$/);
  expect(JSON.stringify(row)).not.toContain(key);
  expect(await lookupResult(key)).toMatchObject({ state: "ready", result: { parts: [
    { tool: "mail", status: "done", value: { tool: "mail", data: output } },
    { tool: "domain", status: "waiting" }, { tool: "links", status: "waiting" }, { tool: "security", status: "waiting" },
  ] } });
});

it("takes over a two-minute stale lease and fences the earlier response", async () => {
  const key = await resultKey("lease.example");
  let release!: (value: typeof output) => void;
  let finishNew!: (value: typeof output) => void;
  const first = new Promise<typeof output>(resolve => { release = resolve; });
  const second = new Promise<typeof output>(resolve => { finishNew = resolve; });
  run.mockImplementationOnce(() => first).mockImplementationOnce(() => second);
  const earlier = runResultPart(key, "mail");
  await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(1));
  setClock(() => new Date(at + 119_999));
  expect(await runResultPart(key, "mail")).toBe(false);
  expect(run).toHaveBeenCalledTimes(1);
  setClock(() => new Date(at + 120_000));
  const later = runResultPart(key, "mail");
  await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(2));
  release(output);
  expect(await earlier).toBe(false);
  finishNew(output);
  expect(await later).toBe(true);
  const [part] = await db().select().from(resultParts).where(eq(resultParts.tool, "mail"));
  expect(part).toMatchObject({ status: "done", attempts: 2 });
});

it("makes a part unknown after three failed attempts and does not claim a fourth", async () => {
  const key = await resultKey("attempts.example");
  run.mockRejectedValue(new Error("Checker unreachable"));
  for (let attempt = 0; attempt < 4; attempt++) await runResultPart(key, "mail");
  expect(run).toHaveBeenCalledTimes(3);
  expect(await lookupResult(key)).toMatchObject({ state: "ready", result: { parts: [
    { tool: "mail", status: "done", value: { tool: "unavailable" } }, { tool: "domain" }, { tool: "links" }, { tool: "security" },
  ] } });
});

it("ends a third stale lease without another checker call", async () => {
  const key = await resultKey("stale.example");
  await db().update(resultParts).set({ status: "running", attempts: 3, leaseUntil: new Date(at) }).where(eq(resultParts.tool, "mail"));
  expect(await runResultPart(key, "mail")).toBe(true);
  expect(run).not.toHaveBeenCalled();
  const [part] = await db().select().from(resultParts).where(eq(resultParts.tool, "mail"));
  expect(part).toMatchObject({ status: "done", attempts: 3, value: { tool: "unavailable" } });
});

it("leaves old links readable when creation is switched off and purges them after 30 days", async () => {
  const key = await resultKey("expiry.example");
  await setFreeChecksEnabled(false);
  expect(await startResult(alpha, "192.0.2.20")).toEqual({ state: "off" });
  expect(await lookupResult(key)).toMatchObject({ state: "ready" });
  expect(await lookupResult(key + "x")).toEqual({ state: "missing" });
  setClock(() => new Date(at + lifetime - 1));
  expect(await lookupResult(key)).toMatchObject({ state: "ready" });
  setClock(() => new Date(at + lifetime));
  expect(await lookupResult(key)).toEqual({ state: "expired" });
  expect(await purgeResults()).toBe(1);
  expect(await db().select().from(results)).toHaveLength(0);
  expect(await db().select().from(resultParts)).toHaveLength(0);
  expect(await lookupResult(key)).toEqual({ state: "expired" });
  await setFreeChecksEnabled(true);
  expect(await startResult(alpha, "192.0.2.20")).toMatchObject({ state: "started" });
});

it("lets a tick finish a result that the browser never visits", async () => {
  const key = await resultKey("abandoned.example");
  run.mockImplementation(async tool => {
    if (tool === "mail") return output;
    if (tool === "domain") return {
      findings: [], records: { A: [], AAAA: [], CNAME: [], TXT: [], NS: [] }, dnsProvider: null,
      authorities: [], certificate: null, hops: [], finalUrl: null, statusCode: null, elapsedMs: 0,
    };
    if (tool === "links") return { links: [], pageUrl: null, status: "unknown", code: "fixture", problems: 0, limited: false };
    return { findings: [], pageUrl: null, status: "unknown", code: "fixture", problems: 0 };
  });
  const ticks = await Promise.all([runWaitingResults(), runWaitingResults()]);
  expect(ticks.reduce((count, tick) => count + tick, 0)).toBe(4);
  expect(run).toHaveBeenCalledTimes(4);
  expect(await runWaitingResults()).toBe(0);
  expect(await lookupResult(key)).toMatchObject({ state: "ready", result: { parts: [
    { tool: "mail", status: "done" }, { tool: "domain", status: "done" },
    { tool: "links", status: "done" }, { tool: "security", status: "done" },
  ] } });
});

it("reruns a completed mail part at the same link and keeps the DKIM selector", async () => {
  const key = await resultKey("recheck.example");
  run.mockResolvedValue(output);
  await runResultPart(key, "mail");
  const { recheckResultPart } = await import("./index");
  expect(await recheckResultPart(key, "mail", "192.0.2.83", "s1")).toEqual({ state: "started" });
  expect(run).toHaveBeenCalledTimes(2);
  expect(run).toHaveBeenLastCalledWith("mail", "recheck.example", "s1");
  expect(await lookupResult(key)).toMatchObject({ state: "ready", result: {
    parts: [{ tool: "mail", status: "done", selector: "s1" }, { tool: "domain" }, { tool: "links" }, { tool: "security" }],
  } });

  const { claim, finish, resetPart } = await import("./repo");
  const [row] = await db().select().from(results).where(eq(results.domain, "recheck.example"));
  const id = row!.id;
  const started = new Date(at);
  const until = new Date(at + 120_000);
  await resetPart(id, "mail");
  const old = await claim(id, "mail", started, until);
  if (old.state !== "claimed") throw new Error("Expected a mail lease.");
  expect(await finish(id, "mail", old.attempt, old.revision, { tool: "mail", data: output })).toBe(true);
  await resetPart(id, "mail");
  const current = await claim(id, "mail", started, until);
  if (current.state !== "claimed") throw new Error("Expected a new mail lease.");
  expect(current.attempt).toBe(old.attempt);
  expect(await finish(id, "mail", old.attempt, old.revision, { tool: "unavailable" })).toBe(false);
  expect(await finish(id, "mail", current.attempt, current.revision, { tool: "mail", data: output })).toBe(true);
});

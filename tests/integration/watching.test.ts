import { once } from "node:events";
import { and, asc, eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { db, env, now, resetClock, setClock } from "../../packages/core/src/providers";
import { addSites, removeSites } from "../../packages/core/src/sites";
import { confirmExpected } from "../../packages/core/src/watching";
import { fixtureInternet } from "../fixtures/internet";
import { watchWorkspace } from "../setup/watch-workspace";
import { subscriptions } from "../../packages/core/src/billing/schema";
import { sites } from "../../packages/core/src/sites/schema";
import { baselines, changes, issues, monitors, observations } from "../../packages/core/src/watching/schema";
import type { Signal } from "../../packages/core/src/watching/types";
import { checkerServer } from "../../apps/checker/src/server";
import { tick } from "../../apps/worker/src/tick";

const domain = "alpha.example";
const day = 86_400_000;
const minute = 60_000;
const anchor = Date.parse("2030-08-01T00:00:00Z");
const expires = Date.parse("2036-12-25T21:10:02Z");
let time = anchor;
let fixture: Awaited<ReturnType<typeof fixtureInternet>>;
let checker: ReturnType<typeof checkerServer>;
let workspace: Awaited<ReturnType<typeof watchWorkspace>>;

beforeAll(async () => {
  vi.stubEnv("CHECKER_URL", "http://127.0.0.1:4419");
  fixture = await fixtureInternet();
  checker = checkerServer({ CHECKER_TOKEN: env().CHECKER_TOKEN, FAKE_SERVICES: "1" }, {
    ...fixture.options, timeouts: { ...fixture.options.timeouts, requestMs: 300 },
  });
  checker.listen(4419, "127.0.0.1");
  await once(checker, "listening");
});
afterAll(async () => {
  await new Promise<void>(resolve => checker.close(() => resolve()));
  await fixture.close();
  vi.unstubAllEnvs();
});
beforeEach(async () => {
  fixture.reset();
  time = anchor;
  setClock(() => new Date(time));
  workspace = await watchWorkspace();
});
afterEach(async () => {
  await workspace.remove();
  resetClock();
});

function mx(priority: number) {
  fixture.dns(domain, "MX", { answers: [{ name: domain, type: "MX", data: { preference: priority, exchange: "." } }] });
}
function txt(name: string, ...values: string[]) {
  fixture.dns(name, "TXT", { answers: values.map(value => ({ name, type: "TXT" as const, data: [Buffer.from(value)] })) });
}
function ipv4(value: string) {
  fixture.dns(domain, "A", { answers: [{ name: domain, type: "A", data: value }] });
}
async function due(kind: "records" | "web" | "certificate") {
  const [monitor] = await db().select({ next: monitors.nextAt }).from(monitors)
    .where(and(eq(monitors.workspaceId, workspace.id), eq(monitors.kind, kind)));
  time = Math.max(time, monitor!.next.getTime());
  return tick();
}
const workspaceIssues = () => db().select().from(issues).where(eq(issues.workspaceId, workspace.id)).orderBy(asc(issues.signal));
const baseline = async (signal: Signal) => (await db().select().from(baselines).where(and(eq(baselines.workspaceId, workspace.id), eq(baselines.signal, signal))))[0];
const records = (values: string[]) => ({ type: "records", values });

it("creates checks immediately, persists their starting values, and only advances last seen for repeat answers", async () => {
  mx(0);
  expect(await addSites(workspace.id, domain)).toMatchObject({ added: 1 });
  expect(await tick()).toMatchObject({ watched: 4 });
  expect((await baseline("mx"))?.value).toEqual(records(["0 ."]));
  expect((await baseline("certificate"))?.value).toMatchObject({ type: "certificate", validTo: new Date(expires).toISOString(), problem: null });
  expect(fixture.webCalls).toHaveLength(2);
  expect(fixture.webCalls).toEqual(expect.arrayContaining([
    expect.objectContaining({ host: domain, method: "HEAD" }),
    expect.objectContaining({ host: domain, method: "GET" }),
  ]));
  await due("records");
  const reads = await db().select().from(observations).where(and(eq(observations.workspaceId, workspace.id), eq(observations.signal, "mx")));
  expect(reads).toHaveLength(1);
  expect(reads[0]).toMatchObject({ firstSeen: new Date(anchor), lastSeen: now() });
  expect(reads[0]!.lastSeen.getTime()).toBeGreaterThan(anchor);
  expect(await workspaceIssues()).toEqual([]);
});

it("confirms distinct mail and DNS changes with one issue per signal, before and after readings, and the correct urgency", async () => {
  const selector = `s1._domainkey.${domain}`;
  const dmarc = `_dmarc.${domain}`;
  const setNs = (value: string) => fixture.dns(domain, "NS", { answers: [{ name: domain, type: "NS", data: value }] });
  const setAAAA = (value: string) => fixture.dns(domain, "AAAA", { answers: [{ name: domain, type: "AAAA", data: value }] });
  const setCname = (value: string) => fixture.dns(domain, "CNAME", { answers: [{ name: domain, type: "CNAME", data: value }] });
  const firstV6 = "2606:2800:220:1::1";
  const nextV6 = "2606:2800:220:1::2";
  const firstDkim = `v=DKIM1; k=ed25519; p=${Buffer.alloc(32, 1).toString("base64")}`;
  mx(0);
  setNs("ns1.example");
  txt(domain, "v=spf1 -all", "owner=first");
  txt(dmarc, "v=DMARC1; p=reject; rua=mailto:test@example.test");
  txt(selector, firstDkim);
  ipv4("93.184.216.34");
  setAAAA(firstV6);
  setCname("one.example");
  await addSites(workspace.id, domain);
  await db().update(sites).set({ dkimSelector: "s1" }).where(eq(sites.workspaceId, workspace.id));
  await tick();

  time += 60 * minute;
  mx(10);
  setNs("ns2.example");
  txt(domain, "v=spf1 +all", "owner=second");
  txt(dmarc);
  txt(selector, "v=DKIM1; p=");
  ipv4("93.184.216.55");
  setAAAA(nextV6);
  setCname("two.example");
  await tick();
  expect(await workspaceIssues()).toEqual([]);
  time += 4 * minute - 1;
  await tick();
  expect(await workspaceIssues()).toEqual([]);
  time += 1;
  await tick();
  const detected = await workspaceIssues();
  expect(detected.map(({ signal, urgency, before, after }) => [signal, urgency, before, after])).toEqual([
    ["a", "this_week", records(["93.184.216.34"]), records(["93.184.216.55"])],
    ["aaaa", "this_week", records([firstV6]), records([nextV6])],
    ["cname", "this_week", records(["one.example"]), records(["two.example"])],
    ["dkim", "this_week", records([firstDkim]), { ...records(["v=DKIM1; p="]), problem: "dkim_empty_key" }],
    ["dmarc", "this_week", records(["v=DMARC1; p=reject; rua=mailto:test@example.test"]), { ...records([]), problem: "dmarc_missing" }],
    ["mx", "now", records(["0 ."]), records(["10 ."])],
    ["ns", "now", records(["ns1.example"]), records(["ns2.example"])],
    ["spf", "this_week", records(["v=spf1 -all"]), { ...records(["v=spf1 +all"]), problem: "spf_all_open" }],
    ["txt", "this_week", records(["owner=first"]), records(["owner=second"])],
  ]);
  await due("records");
  expect((await workspaceIssues()).map(issue => issue.id)).toEqual(detected.map(issue => issue.id));
});

it("drops a disappeared change, ignores unknown, accepts one issue, undoes it, and closes on recovery", async () => {
  fixture.dns(domain, "MX", { rcode: 2 });
  txt(domain, "unreadable\u0000txt");
  await addSites(workspace.id, domain);
  await tick();
  expect(await baseline("mx")).toBeUndefined();
  expect(await baseline("txt")).toBeUndefined();
  mx(0);
  await due("records");
  const starting = (await baseline("mx"))?.value;
  expect(starting).toEqual(records(["0 ."]));

  mx(20);
  await due("records");
  fixture.dns(domain, "MX", { rcode: 2 });
  await due("records");
  expect((await baseline("mx"))?.value).toEqual(starting);
  expect(await workspaceIssues()).toEqual([]);

  mx(20);
  await due("records");
  mx(0);
  await due("records");
  expect(await workspaceIssues()).toEqual([]);

  mx(20);
  await due("records");
  await due("records");
  const [issue] = await workspaceIssues();
  expect(issue).toMatchObject({ signal: "mx", closedAt: null });
  const other = await watchWorkspace();
  try {
    expect(await confirmExpected(other.id, issue!.id)).toBe(false);
    time += 1;
    expect(await confirmExpected(workspace.id, issue!.id)).toBe(true);
    expect((await baseline("mx"))?.value).toEqual(records(["20 ."]));
    await due("records");
    expect((await workspaceIssues())[0]?.closedAs).toBe("expected");
    expect(await confirmExpected(other.id, issue!.id, true)).toBe(false);
    expect(await confirmExpected(workspace.id, issue!.id, true)).toBe(true);
    expect((await workspaceIssues())[0]?.closedAt).toBeNull();
    expect((await baseline("mx"))?.value).toEqual(starting);
    mx(0);
    await due("records");
    expect((await workspaceIssues())[0]?.closedAs).toBe("fixed");
    const history = await db().select().from(changes).where(eq(changes.workspaceId, workspace.id)).orderBy(asc(changes.occurredAt));
    expect(history.map(change => change.kind)).toEqual(["opened", "expected", "undone", "fixed"]);
    expect(await removeSites(workspace.id, [(await db().select().from(sites).where(eq(sites.workspaceId, workspace.id)))[0]!.id])).toBe(1);
    expect(await workspaceIssues()).toEqual([]);
    expect(await baseline("mx")).toBeUndefined();
    expect(await db().select().from(observations).where(eq(observations.workspaceId, workspace.id))).toEqual([]);
  } finally {
    await other.remove();
  }
});

it("alerts for a changed redirect host now and a different path or hop count this week", async () => {
  const redirect = (location: string) => ({ status: 302, headers: { location } });
  fixture.web(domain, "/", redirect(`http://${domain}/start`));
  await addSites(workspace.id, domain);
  await tick();
  fixture.web(domain, "/", redirect(`http://${domain}/path`));
  fixture.web(domain, "/path", redirect(`http://${domain}/next`));
  await due("web");
  await due("web");
  expect(await workspaceIssues()).toMatchObject([{
    signal: "redirects", urgency: "this_week", before: { host: domain, path: "/start", hops: 1 },
    after: { host: domain, path: "/next", hops: 2 },
  }]);
  fixture.web(domain, "/", redirect("http://beta.example/"));
  await due("web");
  await due("web");
  expect(await workspaceIssues()).toMatchObject([{
    signal: "redirects", urgency: "now", after: { host: "beta.example", path: "/", hops: 1 },
  }]);
});

it.each([503, "timeout", "no_address"] as const)("confirms an availability problem (%s), ignores unknown and closes on recovery", async problem => {
  await addSites(workspace.id, domain);
  await tick();
  fixture.web(domain, "/", { status: 429 });
  await due("web");
  expect(await workspaceIssues()).toEqual([]);
  if (problem === "no_address") {
    // The record monitor has its own assertions. Keep this clock run on availability.
    await db().update(monitors).set({ nextAt: new Date(time + day) })
      .where(and(eq(monitors.workspaceId, workspace.id), eq(monitors.kind, "records")));
    fixture.dns(domain, "A", { rcode: 3 });
    fixture.dns(domain, "AAAA", { rcode: 3 });
  } else {
    fixture.web(domain, "/", problem === "timeout" ? { delayMs: 1200 } : { status: problem });
  }
  await due("web");
  expect(await workspaceIssues()).toEqual([]);
  await due("web");
  expect(await workspaceIssues()).toMatchObject([{
    signal: "availability", urgency: "now", before: { available: true, status: 200 }, after: {
      available: false, code: problem === 503 ? "site_http_error" : problem === "timeout" ? "site_timeout" : "no_address",
    },
  }]);
  fixture.reset();
  await due("web");
  expect(await workspaceIssues()).toMatchObject([{ signal: "availability", closedAs: "fixed" }]);
});

it("opens no issue when a site rotates through three known A records during a day", async () => {
  await addSites(workspace.id, domain);
  const addresses = ["93.184.216.34", "93.184.216.35", "93.184.216.36"];
  fixture.dns(domain, "A", { answers: addresses.map(data => ({ name: domain, type: "A", data })) });
  await tick();
  for (let hour = 0; hour < 24; hour++) {
    ipv4(addresses[hour % addresses.length]!);
    await due("records");
  }
  expect((await baseline("a"))?.value).toEqual(records(addresses));
  expect(await workspaceIssues()).toEqual([]);
});

it("records 30, 14, 7 and 1 day reminders on one long-lived certificate issue", async () => {
  time = expires - 31 * day;
  await db().update(subscriptions).set({ paidThrough: new Date(expires + day) }).where(eq(subscriptions.workspaceId, workspace.id));
  await addSites(workspace.id, domain);
  await tick();
  expect(await workspaceIssues()).toEqual([]);
  let issueId = "";
  for (const remaining of [30, 14, 7, 1]) {
    time = expires - remaining * day;
    await due("certificate");
    const [only] = await workspaceIssues();
    issueId ||= only!.id;
    expect(await workspaceIssues()).toMatchObject([{ id: issueId, signal: "certificate", urgency: remaining === 1 ? "now" : "this_week", closedAt: null }]);
  }
  const reminders = await db().select().from(changes)
    .where(and(eq(changes.workspaceId, workspace.id), eq(changes.kind, "reminder"))).orderBy(asc(changes.occurredAt));
  expect(reminders.map(item => [item.issueId, item.milestone])).toEqual([[issueId, 30], [issueId, 14], [issueId, 7], [issueId, 1]]);
});

it("confirms a certificate from the wrong host before opening a now issue", async () => {
  await addSites(workspace.id, "gamma.example");
  await tick();
  expect(await workspaceIssues()).toEqual([]);
  time += 4 * minute;
  await tick();
  expect(await workspaceIssues()).toMatchObject([{ signal: "certificate", urgency: "now", after: { problem: "cert_wrong_name" } }]);
});

it("does not undo an accepted outage after a newer healthy baseline", async () => {
  await addSites(workspace.id, domain);
  await tick();
  fixture.web(domain, "/", { status: 503 });
  await due("web");
  await due("web");
  const [issue] = await workspaceIssues();
  expect(await confirmExpected(workspace.id, issue!.id)).toBe(true);
  fixture.reset();
  await due("web");
  expect((await baseline("availability"))?.value).toMatchObject({ available: true });
  expect(await confirmExpected(workspace.id, issue!.id, true)).toBe(false);
  expect(await workspaceIssues()).toMatchObject([{ closedAs: "expected" }]);
});

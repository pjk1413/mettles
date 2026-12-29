import { and, eq, isNull, ne } from "drizzle-orm";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { watchWorkspace } from "../../../../tests/setup/watch-workspace";
import { subscriptions } from "../billing/schema";
import { db, now, resetClock, setClock, transaction } from "../providers";
import { addSites } from "../sites";
import { sites } from "../sites/schema";
import { workspaces as workspaceRows } from "../workspaces/schema";
import { confirmationDelay, day, leaseDuration, minute, tickLimit } from "./config";
import { purgeWatchHistory, runWatching } from "./index";
import { claimMonitors, lockClaim } from "./repo";
import { addChange, newIssue } from "./repo-history";
import { baselines, changes, issues, monitors, observations } from "./schema";

const { checker } = vi.hoisted(() => ({ checker: vi.fn() }));
vi.mock("../providers/checker", () => ({ callChecker: checker }));

const anchor = Date.parse("2040-01-01T00:00:00Z");
const reading = { type: "records", values: ["93.184.216.34"] } as const;
let time: number;
let workspaces: Awaited<ReturnType<typeof watchWorkspace>>[];

async function paid(plan: "solo" | "agency" = "solo", domains = "alpha.example") {
  const workspace = await watchWorkspace(plan);
  workspaces.push(workspace);
  await addSites(workspace.id, domains);
  return workspace.id;
}

const due = (workspaceId: string) => db().select().from(monitors).where(eq(monitors.workspaceId, workspaceId));

function checked(tool: string) {
  if (tool === "mail") return { findings: [] };
  if (tool === "watch-records") return { A: ["93.184.216.34"], AAAA: [], TXT: [], CNAME: [], NS: [] };
  if (tool === "watch-web") return { finalUrl: "https://alpha.example/", hops: [], availability: { status: "pass", code: "site_answered" }, statusCode: 200 };
  return { certificate: null };
}

beforeEach(() => {
  checker.mockReset().mockImplementation(checked);
  time = anchor;
  workspaces = [];
  setClock(() => new Date(time));
});
afterEach(async () => {
  await Promise.all(workspaces.map(workspace => workspace.remove()));
  resetClock();
});

it("claims a monitor once across two workers, resumes expired leases and fences a stale holder", async () => {
  const workspaceId = await paid();
  let release!: () => void;
  let webStarted!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const waiting = new Promise<void>(resolve => { webStarted = resolve; });
  checker.mockImplementation(async (tool: string) => {
    if (tool === "watch-web") {
      webStarted();
      await gate;
    }
    return checked(tool);
  });
  const first = runWatching();
  try {
    await waiting;
    expect(await runWatching()).toBe(0);
  } finally {
    release();
    expect(await first).toBe(4);
  }
  expect(checker.mock.calls.map(([tool]) => tool).sort()).toEqual(["mail", "security", "watch-certificate", "watch-records", "watch-web"]);
  const rows = await due(workspaceId);
  expect(rows.map(row => row.revision)).toEqual([1, 1, 1, 1]);
  const monitorId = rows.find(row => row.kind === "web")!.id;
  await db().update(monitors).set({ nextAt: new Date(time + day) }).where(and(eq(monitors.workspaceId, workspaceId), ne(monitors.id, monitorId)));
  await db().update(monitors).set({ nextAt: now() }).where(eq(monitors.id, monitorId));
  const [crashed] = await claimMonitors(now(), new Date(time + leaseDuration), 1);
  expect(crashed?.id).toBe(monitorId);
  time += leaseDuration - 1;
  expect(await runWatching()).toBe(0);
  time += 1;
  expect(await runWatching()).toBe(1);
  expect(await transaction(() => lockClaim(crashed!))).toBeNull();
  expect((await due(workspaceId)).find(row => row.id === monitorId)).toMatchObject({ revision: 3, leaseUntil: null });
});

it("skips monitor rows held by a concurrent database transaction", async () => {
  const workspaceId = await paid();
  let release!: () => void;
  let locked!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const acquired = new Promise<void>(resolve => { locked = resolve; });
  const holder = transaction(async () => {
    await db().select().from(monitors).where(eq(monitors.workspaceId, workspaceId)).for("update");
    locked();
    await gate;
  });
  await acquired;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeLimit = new Promise<string>(resolve => { timeout = setTimeout(() => resolve("blocked"), 1500); });
    expect(await Promise.race([runWatching(), timeLimit])).toBe(0);
  } finally {
    clearTimeout(timeout);
    release();
    await holder;
  }
});

it("waits for a workspace operation before locking its monitor", async () => {
  const workspaceId = await paid();
  const [claimed] = await claimMonitors(now(), new Date(time + leaseDuration), 1);
  let ready!: () => void;
  let release!: () => void;
  const locked = new Promise<void>(resolve => { ready = resolve; });
  const gate = new Promise<void>(resolve => { release = resolve; });
  const workspaceOperation = transaction(async () => {
    await db().select().from(workspaceRows).where(eq(workspaceRows.id, workspaceId)).for("update");
    ready();
    await gate;
    const rows = await db().select().from(monitors).where(eq(monitors.id, claimed!.id)).for("update", { noWait: true });
    expect(rows).toHaveLength(1);
  });
  await locked;
  const completion = transaction(() => lockClaim(claimed!));
  try {
    const parked = new Promise<string>(resolve => setTimeout(() => resolve("waiting for workspace"), 250));
    expect(await Promise.race([completion, parked])).toBe("waiting for workspace");
  } finally {
    release();
    await workspaceOperation;
    expect(await completion).toEqual(now());
  }
});

it("spreads 50 simultaneous sites into separate slots and stops taking work at four minutes", async () => {
  const workspaceId = await paid("agency", Array.from({ length: 50 }, (_, index) => `site-${index}.example`).join("\n"));
  checker.mockImplementation((tool: string) => {
    time = anchor + tickLimit;
    return checked(tool);
  });
  expect(await runWatching()).toBe(8);
  expect((await due(workspaceId)).filter(row => row.revision === 0)).toHaveLength(192);
  checker.mockImplementation(checked);
  expect(await runWatching()).toBe(192);

  const web = () => due(workspaceId).then(rows => rows.filter(row => row.kind === "web"));
  const catchUp = await web();
  expect(catchUp).toHaveLength(50);
  time += day;
  expect(await runWatching()).toBe(200);
  const next = await web();
  const tickSlots = next.map(row => Math.ceil(row.nextAt.getTime() / (5 * minute)));
  expect(new Set(tickSlots).size).toBeGreaterThan(1);
  const earliestTick = Math.min(...tickSlots);
  time = earliestTick * 5 * minute;
  await runWatching();
  const nextRows = await web();
  const checkedAgain = nextRows.filter(row => row.nextAt.getTime() !== next.find(prior => prior.id === row.id)!.nextAt.getTime());
  expect(checkedAgain.length).toBeGreaterThan(0);
  expect(checkedAgain.length).toBeLessThan(50);
});

it("skips paused sites and unpaid plans while keeping paid cancellation and grace eligible", async () => {
  const active = await paid();
  const paused = await paid();
  const pastDue = await paid();
  const canceled = await paid();
  const finishedGrace = await paid();
  const unpaid = await paid();
  await db().update(sites).set({ pausedAt: now() }).where(eq(sites.workspaceId, paused));
  await db().update(subscriptions).set({ status: "past_due", graceUntil: new Date(time + day) }).where(eq(subscriptions.workspaceId, pastDue));
  await db().update(subscriptions).set({ status: "past_due", graceUntil: now() }).where(eq(subscriptions.workspaceId, finishedGrace));
  await db().update(subscriptions).set({ status: "canceled" }).where(eq(subscriptions.workspaceId, canceled));
  await db().delete(subscriptions).where(eq(subscriptions.workspaceId, unpaid));
  expect(await runWatching()).toBe(12);
  for (const workspaceId of [active, pastDue, canceled]) expect((await due(workspaceId)).every(row => row.revision === 1)).toBe(true);
  for (const workspaceId of [paused, finishedGrace, unpaid]) expect((await due(workspaceId)).every(row => row.revision === 0)).toBe(true);
});

it("trims matches and closed history daily to each plan, preserving open issues and baselines", async () => {
  const solo = await paid();
  const agency = await paid("agency");
  const paused = await paid();
  await db().update(subscriptions).set({ status: "paused" }).where(eq(subscriptions.workspaceId, paused));
  for (const workspaceId of [solo, agency, paused]) {
    const [monitor] = await due(workspaceId);
    const monitorId = monitor!.id;
    for (const age of [10, 91, 366]) {
      const lastSeen = new Date(time - age * day);
      await db().insert(observations).values({
        workspaceId, monitorId, signal: "a", value: { ...reading, values: [...reading.values] }, firstSeen: lastSeen, lastSeen,
      });
    }
    const longAgo = new Date(time - 367 * day);
    const issue = await newIssue({ workspaceId, monitorId, signal: "mx", before: null, after: { type: "records", values: [] }, openedAt: longAgo, closedAt: longAgo, urgency: "now" });
    await addChange({ workspaceId, monitorId, issueId: issue.id, kind: "opened", urgency: "now", occurredAt: longAgo });
    await newIssue({ workspaceId, monitorId, signal: "txt", before: null, after: { type: "records", values: [] }, openedAt: longAgo, urgency: "this_week" });
    await db().insert(baselines).values({ workspaceId, monitorId, signal: "a", value: { type: "records", values: ["1"] }, firstSeen: longAgo });
  }
  const count = async (workspaceId: string) => (await db().select().from(observations).where(eq(observations.workspaceId, workspaceId))).length;
  await Promise.all([purgeWatchHistory(), purgeWatchHistory()]);
  expect(await count(solo)).toBe(1);
  expect(await count(agency)).toBe(2);
  expect(await count(paused)).toBe(3);
  expect(await db().select().from(issues).where(eq(issues.workspaceId, solo))).toMatchObject([{ signal: "txt", closedAt: null }]);
  expect(await db().select().from(changes).where(eq(changes.workspaceId, solo))).toEqual([]);
  expect(await db().select().from(baselines).where(eq(baselines.workspaceId, solo))).toHaveLength(1);
  const [monitor] = await due(solo);
  const stale = new Date(time - 91 * day);
  await db().insert(observations).values({ workspaceId: solo, monitorId: monitor!.id, signal: "a", firstSeen: stale, lastSeen: stale });
  expect(await purgeWatchHistory()).toBe(0);
  expect(await count(solo)).toBe(2);
  time += day;
  await purgeWatchHistory();
  expect(await count(solo)).toBe(1);
});

it("starts a 100-day certificate's reminders at 14 days, without waiting for confirmation", async () => {
  const workspaceId = await paid();
  const expiration = anchor + 30 * day;
  checker.mockImplementation((tool: string) => tool === "watch-certificate"
    ? { certificate: { validFrom: new Date(expiration - 100 * day).toISOString(), validTo: new Date(expiration).toISOString() }, finding: { code: "cert_valid" } }
    : checked(tool));
  expect(await runWatching()).toBe(4);
  expect(await db().select().from(issues).where(eq(issues.workspaceId, workspaceId))).toEqual([]);
  time += 16 * day;
  expect(await runWatching()).toBe(4);
  const open = await db().select().from(issues).where(and(eq(issues.workspaceId, workspaceId), isNull(issues.closedAt)));
  expect(open).toMatchObject([{ signal: "certificate", urgency: "this_week", reminders: [14] }]);
  time += confirmationDelay;
  await runWatching();
  expect(await db().select().from(changes).where(eq(changes.workspaceId, workspaceId))).toMatchObject([{ kind: "reminder", milestone: 14 }]);
});

it.each(["pause", "expiry"])("rereads plan access under the workspace lock before trimming (%s)", async condition => {
  const workspaceId = await paid();
  const [monitor] = await due(workspaceId);
  const stale = new Date(time - 400 * day);
  if (condition === "expiry") {
    await db().update(subscriptions).set({ paidThrough: new Date(time + minute) }).where(eq(subscriptions.workspaceId, workspaceId));
  }
  await db().insert(observations).values({
    workspaceId, monitorId: monitor!.id, signal: "a", firstSeen: stale, lastSeen: stale,
  });
  let ready!: () => void;
  let release!: () => void;
  const locked = new Promise<void>(resolve => { ready = resolve; });
  const gate = new Promise<void>(resolve => { release = resolve; });
  const pause = transaction(async () => {
    await db().select().from(workspaceRows).where(eq(workspaceRows.id, workspaceId)).for("update");
    ready();
    await gate;
    if (condition === "pause") await db().update(subscriptions).set({ status: "paused" }).where(eq(subscriptions.workspaceId, workspaceId));
    else time += minute;
  });
  await locked;
  const sweep = purgeWatchHistory();
  try {
    const parked = new Promise<string>(resolve => setTimeout(() => resolve("waiting for workspace"), 250));
    expect(await Promise.race([sweep, parked])).toBe("waiting for workspace");
  } finally {
    release();
    await pause;
    await sweep;
  }
  expect(await db().select().from(observations).where(eq(observations.workspaceId, workspaceId))).toHaveLength(1);
});

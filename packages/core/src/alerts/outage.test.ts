import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { watchWorkspace } from "../../../../tests/setup/watch-workspace";
import { queueEmail, retryMessages } from "../outbox";
import { messages } from "../outbox/schema";
import { db, log, now, resetClock, setClock } from "../providers";
import { addSites } from "../sites";
import { runWatchCycle } from "../watching";
import { beginWatchRun, finishWatchRun } from "../watching/repo-runs";
import { issues, monitors } from "../watching/schema";
import { queueWatchAlerts } from "./index";
import { addRecipient, confirmRecipient } from "./repo";

const { check } = vi.hoisted(() => ({ check: vi.fn() }));
vi.mock("../providers/checker", () => ({ callChecker: check }));
const minute = 60_000;
let time: number;
let workspace: Awaited<ReturnType<typeof watchWorkspace>>;
let down: string[];
let slowWeb: boolean;

beforeEach(async () => {
  time = Date.parse("2049-08-12T00:00:00Z");
  setClock(() => new Date(time));
  workspace = await watchWorkspace();
  const recipient = await addRecipient(workspace.id, "outage-alert@example.test", now());
  await confirmRecipient(workspace.id, recipient.id, now());
  await addSites(workspace.id, "alpha.example\nbeta.example\ngamma.example");
  down = [];
  slowWeb = false;
  check.mockReset().mockImplementation((tool: string, domain: string) => {
    if (tool === "mail") return { findings: [] };
    if (tool === "watch-records") return { NS: [], A: [], AAAA: [], CNAME: [], TXT: [] };
    if (tool === "watch-certificate") return { certificate: null };
    if (tool === "security") return { code: "security_unavailable" };
    if (slowWeb) {
      slowWeb = false;
      time += 70_000;
    }
    const failed = down.includes(domain);
    return { finalUrl: `https://${domain}/`, hops: [], statusCode: failed ? 503 : 200, availability: {
      status: failed ? "problem" : "pass", code: failed ? "site_http_error" : "site_answered",
    } };
  });
});
afterEach(async () => {
  await workspace.remove();
  await db().delete(messages).where(eq(messages.destination, "outage-alert@example.test"));
  resetClock();
  vi.restoreAllMocks();
});

it("holds a widespread outage, retries all checked sites next tick, and stays quiet after recovery", async () => {
  const logger = vi.spyOn(log, "error").mockImplementation(() => {});
  expect(await runWatchCycle()).toMatchObject({ watched: 12, suspect: false });
  time += 15 * minute;
  down = ["alpha.example", "beta.example"];
  const started = time;
  slowWeb = true;
  expect((await runWatchCycle()).suspect).toBe(true);
  const scheduled = await db().select().from(monitors).where(and(eq(monitors.workspaceId, workspace.id), eq(monitors.kind, "web")));
  expect(scheduled.every(row => row.nextAt.getTime() <= started + 5 * minute)).toBe(true);

  time += 5 * minute;
  expect((await runWatchCycle()).suspect).toBe(true);
  expect(await db().select().from(issues).where(eq(issues.workspaceId, workspace.id))).toMatchObject([
    { signal: "availability", closedAt: null }, { signal: "availability", closedAt: null },
  ]);
  expect(await queueWatchAlerts()).toBe(0);
  const web = await db().select().from(monitors).where(and(eq(monitors.workspaceId, workspace.id), eq(monitors.kind, "web")));
  const older = new Date(time - minute);
  const delayedRun = await beginWatchRun(older);
  await finishWatchRun(delayedRun, now(), false, web.map(row => ({
    id: row.id, workspaceId: row.workspaceId, at: older, available: true,
  })), now());
  expect(await queueWatchAlerts()).toBe(0);
  expect((await db().select().from(monitors).where(eq(monitors.id, web[0]!.id)))[0]?.availabilityVerifiedAt).toEqual(older);
  expect(logger).toHaveBeenCalledTimes(2);
  expect(logger).toHaveBeenCalledWith("watch_availability_suspect", { checked: 3, down: 2 });

  time += 5 * minute;
  down = [];
  expect((await runWatchCycle()).suspect).toBe(false);
  expect(await db().select().from(issues).where(eq(issues.workspaceId, workspace.id))).toMatchObject([
    { signal: "availability", closedAs: "fixed" }, { signal: "availability", closedAs: "fixed" },
  ]);
  expect(await queueWatchAlerts()).toBe(0);
  expect(await db().select().from(messages).where(eq(messages.destination, "outage-alert@example.test"))).toEqual([]);
});

it("does not suppress a confirmed outage affecting one of three checked sites", async () => {
  await runWatchCycle();
  time += 15 * minute;
  down = ["alpha.example"];
  expect((await runWatchCycle()).suspect).toBe(false);
  expect(await queueWatchAlerts()).toBe(0);
  time += 5 * minute;
  await db().update(monitors).set({ nextAt: now() }).where(and(eq(monitors.workspaceId, workspace.id), eq(monitors.kind, "web")));
  expect((await runWatchCycle()).suspect).toBe(false);
  expect(await queueWatchAlerts()).toBe(1);
});

it("holds alert outbox retries during a suspect run while permitting confirmation mail", async () => {
  const email = { to: "outage-alert@example.test", subject: "Fixture", text: "Fixture", html: "<p>Fixture</p>" };
  await queueEmail("alert/test/held-retry", "alert", email);
  await queueEmail("confirm/test/outage", "confirm-email", email);
  expect(await retryMessages(true)).toBe(1);
  const rows = await db().select().from(messages).where(eq(messages.destination, email.to));
  expect(rows.find(row => row.kind === "alert")).toMatchObject({ sentAt: null, tries: 0 });
  expect(rows.find(row => row.kind === "confirm-email")).toMatchObject({ sentAt: now(), tries: 1 });
});

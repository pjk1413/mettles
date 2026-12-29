import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { watchWorkspace } from "../../../../tests/setup/watch-workspace";
import { db, now, resetClock, setClock } from "../providers";
import { addSites } from "../sites";
import { day, leaseDuration, minute } from "./config";
import { claimMonitors } from "./repo";
import { newIssue, saveBaseline } from "./repo-history";
import { siteMonitorSettings, watchSite } from "./repo-view";
import { watchOverview, watchSiteDetail } from "./service-view";
import { changeSiteSettings, manualIssueCheck, markSiteIssueExpected, pauseSite } from "./service-site";
import { runWatching } from "./service";
import type { MonitorKind, Reading, Signal } from "./types";
import { eq } from "drizzle-orm";
import { changes, monitors, observations } from "./schema";

const { checker } = vi.hoisted(() => ({ checker: vi.fn() }));
vi.mock("../providers/checker", () => ({ callChecker: checker }));
const domain = "alpha.example";
const other = "beta.example";
const initial = Date.parse("2042-04-01T00:00:00.000Z");
const mail = (...values: string[]): Reading => ({ type: "records", values });
const web = (available: boolean): Reading => ({
  type: "availability", available, code: available ? "site_answered" : "site_http_error", status: available ? 200 : 503,
});
let at: number;
let space: Awaited<ReturnType<typeof watchWorkspace>>;
let mxValue: string;
let available: boolean;
let certificate: { validFrom: string; validTo: string } | null;

beforeEach(async () => {
  at = initial;
  mxValue = "10 gamma.example";
  available = false;
  certificate = null;
  setClock(() => new Date(at));
  checker.mockReset().mockImplementation((tool: string) => {
    if (tool === "mail") return { findings: [{ kind: "mx", raw: [mxValue], status: "pass" }] };
    if (tool === "watch-records") return { NS: [], A: [], AAAA: [], CNAME: [], TXT: [] };
    if (tool === "watch-web") return { finalUrl: `https://${domain}/`, hops: [], availability: { code: available ? "site_answered" : "site_http_error",
      status: available ? "pass" : "problem" }, statusCode: available ? 200 : 503 };
    return { certificate, finding: { code: "cert_valid" } };
  });
  space = await watchWorkspace();
  expect(await addSites(space.id, [domain, other].join("\n"))).toMatchObject({ added: 2 });
});
afterEach(async () => {
  await space.remove();
  resetClock();
});

async function issueFor(host: string, kind: MonitorKind, signal: Signal, before: Reading, after: Reading, urgency: "now" | "this_week" = "now") {
  const site = await watchSite(space.id, host);
  const rows = await db().select().from(monitors).where(eq(monitors.siteId, site!.id));
  const monitor = rows.find(row => row.kind === kind)!;
  const workspaceId = space.id;
  await saveBaseline({ workspaceId, monitorId: monitor.id, signal, value: before, firstSeen: now() });
  return newIssue({ workspaceId, monitorId: monitor.id, signal, before, after, openedAt: now(), urgency });
}

it("enforces the one-minute limit per site across concurrent requests for different issues", async () => {
  const mx = await issueFor(domain, "records", "mx", mail("10 beta.example"), mail(mxValue));
  const outage = await issueFor(domain, "web", "availability", web(true), web(false));
  const secondSite = await issueFor(other, "web", "availability", web(true), web(false));
  expect(await manualIssueCheck(space.id, other, mx.id)).toBe("missing");
  const simultaneous = await Promise.all([
    manualIssueCheck(space.id, domain, mx.id), manualIssueCheck(space.id, domain, outage.id),
  ]);
  expect(new Set(simultaneous)).toEqual(new Set(["still_here", "limited"]));
  expect(await manualIssueCheck(space.id, other, secondSite.id)).toBe("still_here");
  at += minute - 1;
  expect(await manualIssueCheck(space.id, domain, outage.id)).toBe("limited");
  at += 1;
  available = true;
  expect(await manualIssueCheck(space.id, domain, outage.id)).toBe("closed");
  const detail = await watchSiteDetail(space.id, domain);
  expect(detail?.problems.map(problem => problem.id)).toEqual([mx.id]);
  expect(detail?.changes).toMatchObject([{ change: { kind: "fixed", before: web(false), after: web(true) } }]);
});

it("filters workspace issues by urgency and by most recent within each urgency", async () => {
  const first = await issueFor(domain, "records", "mx", mail("10 beta.example"), mail(mxValue));
  at += minute;
  const week = await issueFor(other, "records", "dmarc", mail("v=DMARC1; p=reject"), mail(), "this_week");
  at += minute;
  const second = await issueFor(domain, "web", "availability", web(true), web(false));
  expect((await watchOverview(space.id)).problems.map(({ issue }) => issue.id)).toEqual([second.id, first.id, week.id]);
});

it("only allows undo during the 30 days after accepting a change", async () => {
  const issue = await issueFor(domain, "records", "mx", mail("10 beta.example"), mail(mxValue));
  expect(await markSiteIssueExpected(space.id, other, issue.id)).toBe("missing");
  expect(await markSiteIssueExpected(space.id, domain, issue.id)).toBe("saved");
  at += 30 * day - 1;
  expect(await markSiteIssueExpected(space.id, domain, issue.id, true)).toBe("saved");
  expect(await markSiteIssueExpected(space.id, domain, issue.id)).toBe("saved");
  at += 30 * day;
  expect(await markSiteIssueExpected(space.id, domain, issue.id, true)).toBe("unavailable");
});

it("applies saved monitor choices and passes the validated selector only for the chosen site", async () => {
  expect(await changeSiteSettings(space.id, domain, ["records"], "not/a/selector")).toBe("selector");
  expect(await changeSiteSettings(space.id, domain, ["records"], "S1")).toBe("saved");
  expect(await pauseSite(space.id, other, true)).toBe(true);
  expect(await runWatching()).toBe(1);
  expect(checker.mock.calls).toEqual([["mail", domain, "s1"], ["watch-records", domain]]);
  const site = await watchSite(space.id, domain);
  expect(await siteMonitorSettings(space.id, site!.id)).toEqual(expect.arrayContaining([
    { kind: "records", enabled: true, lastState: "unknown" },
    { kind: "certificate", enabled: false, lastState: null },
    { kind: "web", enabled: false, lastState: null },
    { kind: "security", enabled: false, lastState: null },
  ]));
  expect(await pauseSite(space.id, domain, true)).toBe(true);
  at += day;
  expect(await runWatching()).toBe(0);
  expect(await pauseSite(space.id, domain, false)).toBe(true);
  expect(await runWatching()).toBe(1);
});

it("shows a healthy certificate renewal in history without opening an issue", async () => {
  certificate = { validFrom: new Date(at - day).toISOString(), validTo: new Date(at + 80 * day).toISOString() };
  available = true;
  expect(await runWatching()).toBe(8);
  const before = certificate.validTo;
  at += day;
  certificate = { validFrom: now().toISOString(), validTo: new Date(at + 90 * day).toISOString() };
  expect(await runWatching()).toBe(8);
  const detail = await watchSiteDetail(space.id, domain);
  expect(detail?.problems).toEqual([]);
  expect(detail?.changes).toMatchObject([{ change: {
    kind: "renewed", before: { validTo: before }, after: { validTo: certificate.validTo },
  } }]);
});

it("records an attempted check without treating unknown readings as fine", async () => {
  checker.mockRejectedValue(new Error("Fixture checker unavailable"));
  expect(await runWatching()).toBe(8);
  expect((await watchOverview(space.id)).sites).toMatchObject([
    { domain, lastChecked: now(), state: "unknown" }, { domain: other, lastChecked: now(), state: "unknown" },
  ]);
  expect((await watchOverview(space.id)).problems).toEqual([]);
});

it("retains the Undo action when more than 50 recent changes follow an eligible decision", async () => {
  const issue = await issueFor(domain, "records", "mx", mail("10 beta.example"), mail(mxValue));
  expect(await markSiteIssueExpected(space.id, domain, issue.id)).toBe("saved");
  await db().insert(changes).values(Array.from({ length: 51 }, (_, index) => ({
    workspaceId: space.id, monitorId: issue.monitorId, kind: "renewed" as const, urgency: "this_week" as const, occurredAt: new Date(at + (index + 1) * minute),
  })));
  at += day;
  const detail = await watchSiteDetail(space.id, domain);
  expect(detail?.changes).toHaveLength(51);
  expect(detail?.changes.at(-1)).toMatchObject({ undoable: true, change: { kind: "expected", issueId: issue.id } });
});

it("keeps the lease on a settings change and hides the old selector's observation", async () => {
  await pauseSite(space.id, other, true);
  await changeSiteSettings(space.id, domain, ["records"], "s1");
  const site = await watchSite(space.id, domain);
  const [held] = await claimMonitors(now(), new Date(at + leaseDuration), 1);
  expect(held).toMatchObject({ siteId: site?.id, kind: "records", dkimSelector: "s1" });
  await db().insert(observations).values({
    workspaceId: space.id, monitorId: held!.id, signal: "dkim", value: mail("old"), firstSeen: now(), lastSeen: now(),
  });
  at += minute;
  await changeSiteSettings(space.id, domain, ["records"], "s2");
  expect((await watchSiteDetail(space.id, domain))?.readings.some(reading => reading.signal === "dkim")).toBe(false);
  expect(await runWatching()).toBe(0);
  at = initial + leaseDuration;
  expect(await runWatching()).toBe(1);
  expect(checker.mock.calls).toEqual([["mail", domain, "s2"], ["watch-records", domain]]);
});

import type { HeaderFinding, SecurityResult } from "@mettles/checks/security";
import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { watchWorkspace } from "../../../../tests/setup/watch-workspace";
import { alertKind, queueWatchAlerts, updateAlertSettings } from "../alerts";
import { addRecipient, confirmRecipient } from "../alerts/repo";
import { messages } from "../outbox/schema";
import { db, now, resetClock, setClock } from "../providers";
import { addSites } from "../sites";
import { confirmationDelay, day } from "./config";
import { checkSiteSecurity, runWatching, watchSiteDetail } from "./index";
import { issues, monitors } from "./schema";
import { securityLosses } from "./service-security";

const { checker } = vi.hoisted(() => ({ checker: vi.fn() }));
vi.mock("../providers/checker", () => ({ callChecker: checker }));

const domain = "alpha.example";
const to = "security-alert@example.test";
let at: number;
let workspace: Awaited<ReturnType<typeof watchWorkspace>>;
let result: Pick<SecurityResult, "code" | "findings">;

function header(name: HeaderFinding["name"], value: string | null, extra: Partial<HeaderFinding> = {}): HeaderFinding {
  return { name, value, source: value ? name : null, status: value ? "pass" : "problem",
    code: value ? "header_present" : "header_missing", ...extra };
}

const initial = [
  header("strict-transport-security", "max-age=31536000", { maxAge: 31536000 }),
  header("content-security-policy", "default-src 'self'; frame-ancestors 'none'"),
  header("x-content-type-options", "nosniff"),
  header("referrer-policy", "strict-origin-when-cross-origin"),
  header("permissions-policy", null),
  header("frame-protection", "frame-ancestors 'none'", { source: "content-security-policy" }),
];

const weakened = [
  header("strict-transport-security", "max-age=20000000", { maxAge: 20000000 }),
  header("content-security-policy", "default-src 'self'; frame-ancestors 'self'"),
  header("x-content-type-options", null),
  initial[3]!,
  initial[4]!,
  header("frame-protection", "frame-ancestors 'self'", { source: "content-security-policy" }),
];

const setHeaders = (findings: HeaderFinding[]) => { result = { code: "security_checked", findings }; };
const allIssues = () => db().select().from(issues).where(eq(issues.workspaceId, workspace.id));
const alerts = () => db().select().from(messages).where(and(eq(messages.destination, to), eq(messages.kind, "alert")));

beforeEach(async () => {
  at = Date.parse("2040-01-01T00:00:00Z");
  setClock(() => new Date(at));
  workspace = await watchWorkspace();
  await addSites(workspace.id, domain);
  const recipient = await addRecipient(workspace.id, to, now());
  await confirmRecipient(workspace.id, recipient.id, now());
  setHeaders(initial);
  checker.mockReset().mockImplementation((tool: string) => {
    switch (tool) {
      case "security": return result;
      case "mail": return { findings: [] };
      case "watch-records": return { A: [], AAAA: [], TXT: [], CNAME: [], NS: [] };
      case "watch-web": return { finalUrl: `https://${domain}/`, hops: [], availability: { status: "pass", code: "site_answered" }, statusCode: 200 };
      case "watch-certificate": return { certificate: null };
    }
  });
});

afterEach(async () => {
  await workspace.remove();
  await db().delete(messages).where(eq(messages.destination, to));
  resetClock();
});

it("confirms removals and weaker protections together, then releases one email when enabled", async () => {
  expect(await runWatching()).toBe(4);
  expect(checker.mock.calls).toContainEqual(["security", domain]);
  const detail = await watchSiteDetail(workspace.id, domain);
  expect(detail?.readings.find(row => row.signal === "security")?.value).toEqual({ type: "security", headers: initial });
  expect(await allIssues()).toEqual([]);

  result = { code: "security_page_unavailable", findings: [] };
  expect(await checkSiteSecurity(workspace.id, domain)).toBe("unknown");
  expect(await checkSiteSecurity(workspace.id, domain)).toBe("limited");
  expect(await allIssues()).toEqual([]);
  setHeaders(weakened);
  at += day;
  expect(await checkSiteSecurity(workspace.id, domain)).toBe("checked");
  expect(await allIssues()).toEqual([]);
  at += confirmationDelay - 1;
  await db().update(monitors).set({ nextAt: now() }).where(and(eq(monitors.workspaceId, workspace.id), eq(monitors.kind, "security")));
  await runWatching();
  expect(await allIssues()).toEqual([]);
  at += 1;
  await runWatching();
  const rows = await allIssues();
  expect(rows).toMatchObject([{ signal: "security", urgency: "this_week", closedAt: null }]);
  expect(securityLosses(rows[0]!.before, rows[0]!.after)).toEqual([
    { before: initial[0], after: weakened[0] }, { before: initial[2], after: weakened[2] }, { before: initial[5], after: weakened[5] },
  ]);

  expect(await queueWatchAlerts()).toBe(0);
  expect(await alerts()).toEqual([]);
  await updateAlertSettings(workspace.id, { enabled: [...alertKind.options], from: "", until: "" });
  expect(await queueWatchAlerts()).toBe(1);
  expect(await queueWatchAlerts()).toBe(0);
  expect(await alerts()).toHaveLength(1);

  setHeaders(initial);
  expect(await checkSiteSecurity(workspace.id, domain)).toBe("checked");
  expect(await allIssues()).toMatchObject([{ closedAs: "fixed" }]);
});

it("adds previously missing headers to the baseline even while another loss is open", async () => {
  await runWatching();
  at += day;
  setHeaders(weakened);
  await checkSiteSecurity(workspace.id, domain);
  at += confirmationDelay;
  await runWatching();
  const [opened] = await allIssues();
  const permission = header("permissions-policy", "camera=()");
  at += confirmationDelay;
  setHeaders(weakened.map(value => value.name === permission.name ? permission : value));
  await checkSiteSecurity(workspace.id, domain);
  at += confirmationDelay;
  setHeaders(weakened);
  await checkSiteSecurity(workspace.id, domain);
  at += confirmationDelay;
  await runWatching();
  const rows = await allIssues();
  expect(rows).toMatchObject([{ id: opened!.id, signal: "security", closedAt: null }]);
  expect(securityLosses(rows[0]!.before, rows[0]!.after)).toContainEqual({ before: permission, after: initial[4] });
});

it.each([
  ["https://*.example.test:*", "https://team.example.test:8443", false],
  ["*.example.test", "https://*.example.test", false],
  ["https://team.example.test:443", "https://team.example.test:*", true],
  ["https:", "*", true],
  ["'none'", "'self'", true],
] as const)("compares frame-ancestors %s with %s", (saved, current, losesProtection) => {
  const frame = (sources: string) => ({
    type: "security" as const, headers: [
      header("frame-protection", `frame-ancestors ${sources}`, { source: "content-security-policy" }),
    ],
  });
  expect(securityLosses(frame(saved), frame(current))).toHaveLength(losesProtection ? 1 : 0);
});

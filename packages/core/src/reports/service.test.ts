import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, it } from "vitest";
import { watchWorkspace } from "../../../../tests/setup/watch-workspace";
import { subscriptions } from "../billing/schema";
import { checkDigest, db, now, resetClock, setClock } from "../providers";
import { addSites, listSites, removeSites } from "../sites";
import { changes, issues, monitors, observations } from "../watching/schema";
import { changeWorkspaceName } from "../workspaces";
import { createReport, readClientReport, reportList, turnOffReport } from "./index";
import { reports } from "./schema";

const privateEmail = "customer-sensitive@internal.example";
const privateUrl = "https://gamma.example/account/private/8r7";
const privateJob = "Internal backup key that should not be in reports";
const at = new Date("2040-01-01T09:00:00Z");
let owner: Awaited<ReturnType<typeof watchWorkspace>>;
let other: Awaited<ReturnType<typeof watchWorkspace>>;
let site: string;
let foreign: string;

beforeEach(async () => {
  setClock(() => at);
  owner = await watchWorkspace("agency");
  other = await watchWorkspace("solo");
  await addSites(owner.id, "alpha.example\nbeta.example");
  await addSites(other.id, "gamma.example");
  site = (await listSites(owner.id)).find(row => row.domain === "alpha.example")!.id;
  foreign = (await listSites(other.id))[0]!.id;
});
afterEach(async () => {
  await owner.remove();
  await other.remove();
  resetClock();
});

async function create(sections = ["mail", "web"]) {
  const result = await createReport(owner.id, { siteId: site, sections });
  if (result.state !== "created") throw new Error("Could not create the report fixture.");
  const listing = (await reportList(owner.id)).find(item => item.id === result.id)!;
  return { ...listing, key: listing.href.split("/").at(-1)! };
}

it("requires Agency and site ownership, validates sections, and only stores a digest and an encrypted copy", async () => {
  expect(await createReport(other.id, { siteId: foreign, sections: ["mail"] })).toEqual({ state: "plan" });
  expect(await createReport(owner.id, { siteId: foreign, sections: ["mail"] })).toEqual({ state: "missing" });
  expect(await createReport(owner.id, { siteId: site, sections: [] })).toEqual({ state: "invalid" });
  expect(await createReport(owner.id, { siteId: site, sections: ["jobs"] })).toEqual({ state: "invalid" });
  const result = await create(["mail", "mail"]);
  const another = await create();
  expect(another.key).not.toBe(result.key);
  const [stored] = await db().select().from(reports).where(eq(reports.id, result.id));
  expect(stored).toMatchObject({ workspaceId: owner.id, siteId: site, sections: ["mail"], keyDigest: checkDigest("client-report", result.key) });
  expect(JSON.stringify(stored)).not.toContain(result.key);
  expect(await reportList(other.id)).toEqual([]);
  expect(await turnOffReport(other.id, result.id)).toBe(false);
  expect(await readClientReport(result.key)).toMatchObject({ domain: "alpha.example" });
});

it("publishes only selected, site-scoped summaries and recent changes", async () => {
  expect(await changeWorkspaceName(owner.id, privateEmail)).toBe(false);
  expect(await changeWorkspaceName(owner.id, "Cedar Web Studio")).toBe(true);
  const checks = await db().select().from(monitors).where(eq(monitors.siteId, site));
  const mail = checks.find(check => check.kind === "records")!;
  const web = checks.find(check => check.kind === "web")!;
  await db().update(monitors).set({ lastState: "known" }).where(eq(monitors.id, mail.id));
  await db().update(monitors).set({ lastState: "known" }).where(eq(monitors.id, web.id));
  const mailRecord = { type: "records" as const, values: [privateEmail, privateJob] };
  const webRecord = { type: "redirect" as const, host: "gamma.example", path: privateUrl, protocol: "https:", hops: 1 };
  const down = { type: "availability" as const, available: false, code: "server-error", status: 503 };
  await db().insert(observations).values([
    { workspaceId: owner.id, monitorId: mail.id, signal: "spf", value: mailRecord, firstSeen: now(), lastSeen: now() },
    { workspaceId: owner.id, monitorId: web.id, signal: "redirects", value: webRecord, firstSeen: now(), lastSeen: now() },
    { workspaceId: owner.id, monitorId: web.id, signal: "availability", value: down, firstSeen: now(), lastSeen: now() },
  ]);
  const [mailIssue, webIssue] = await db().insert(issues).values([
    { workspaceId: owner.id, monitorId: mail.id, signal: "spf", urgency: "now", after: mailRecord, openedAt: now() },
    { workspaceId: owner.id, monitorId: web.id, signal: "redirects", urgency: "now", after: webRecord, openedAt: now() },
    { workspaceId: owner.id, monitorId: web.id, signal: "availability", urgency: "now", after: down, openedAt: now() },
  ]).returning();
  await db().insert(changes).values([
    { workspaceId: owner.id, monitorId: mail.id, issueId: mailIssue!.id, kind: "opened", urgency: "now", occurredAt: now(), after: mailRecord },
    { workspaceId: owner.id, monitorId: web.id, issueId: webIssue!.id, kind: "opened", urgency: "now", occurredAt: now(), after: webRecord },
    { workspaceId: owner.id, monitorId: mail.id, issueId: mailIssue!.id, kind: "fixed", urgency: "now", occurredAt: new Date("2039-11-29"), after: mailRecord },
  ]);
  const { key } = await create(["mail"]);
  const report = await readClientReport(key);
  expect(report).toMatchObject({
    name: "Cedar Web Studio", domain: "alpha.example",
    readings: [{ label: "Mail records", text: "Needs attention", state: "problem" }, { label: "DNS" }],
    changes: [{ title: "SPF changed" }],
  });
  const published = JSON.stringify(report);
  for (const forbidden of [privateEmail, privateUrl, privateJob, "beta.example", "gamma.example", key, owner.id, site, mailIssue!.id]) {
    expect(published).not.toContain(forbidden);
  }
  const webReport = await create(["web"]);
  const publishedWeb = await readClientReport(webReport.key);
  expect(publishedWeb?.readings).toContainEqual({ label: "Availability", text: "Needs attention", state: "problem" });
  expect(JSON.stringify(publishedWeb)).not.toContain(privateUrl);
  expect(JSON.stringify(publishedWeb)).not.toContain("gamma.example");
});

it("gives the same unavailable result after revocation, downgrade, site removal or a wrong key", async () => {
  const first = await create();
  const second = await create();
  expect(await turnOffReport(owner.id, first.id)).toBe(true);
  expect(await turnOffReport(owner.id, first.id)).toBe(false);
  expect(await readClientReport(first.key)).toBeNull();
  expect(await readClientReport("A".repeat(43))).toBeNull();
  expect(await readClientReport("not-a-key")).toBeNull();
  await db().update(subscriptions).set({ plan: "solo" }).where(eq(subscriptions.workspaceId, owner.id));
  expect(await readClientReport(second.key)).toBeNull();
  await db().update(subscriptions).set({ plan: "agency" }).where(eq(subscriptions.workspaceId, owner.id));
  await removeSites(owner.id, [site]);
  expect(await readClientReport(second.key)).toBeNull();
  expect(await reportList(owner.id)).toEqual([]);
  expect(await db().select().from(reports).where(eq(reports.workspaceId, owner.id))).toEqual([]);
});

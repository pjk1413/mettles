import { mkdir, mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { eq, inArray } from "drizzle-orm";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { watchWorkspace } from "../../../../tests/setup/watch-workspace";
import { deliverEmail, retryMessages } from "../outbox";
import { claimMessage } from "../outbox/repo";
import { messages } from "../outbox/schema";
import { db, now, resetClock, setClock, unseal, type Email } from "../providers";
import * as mail from "../providers/mail";
import { addSites } from "../sites";
import { watchSite } from "../watching/repo-view";
import { newIssue, addChange, updateIssue } from "../watching/repo-history";
import { monitors, observations, watchRuns } from "../watching/schema";
import type { Reading, Signal, Urgency } from "../watching";
import { workspaces } from "../workspaces/schema";
import { addAlertRecipient, alertLinkPurpose, followAlertLink, queueWatchAlerts, sendTestAlerts, updateAlertSettings } from "./index";
import { recipientsFor } from "./repo";
import { quietNow } from "./service-time";
import { alertKind } from "./types";

const anchor = Date.parse("2030-11-03T01:05:00Z");
const minute = 60_000;
let time: number;
let workspace: Awaited<ReturnType<typeof watchWorkspace>>;
let directory: string;
let addresses: string[];
let sink: mail.MailProvider;
let send: ReturnType<typeof vi.fn<mail.MailProvider["send"]>>;

beforeEach(async () => {
  time = anchor;
  setClock(() => new Date(time));
  workspace = await watchWorkspace("agency");
  addresses = [];
  await mkdir(".cache", { recursive: true });
  directory = await mkdtemp(resolve(".cache/F14-mail-"));
  sink = mail.fakeMail(directory);
  send = vi.fn<mail.MailProvider["send"]>(sink.send);
  vi.spyOn(mail, "mailProvider").mockReturnValue({ send });
});
afterEach(async () => {
  await workspace.remove();
  if (addresses.length) await db().delete(messages).where(inArray(messages.destination, addresses));
  if (directory) await rm(directory, { recursive: true, force: true });
  resetClock();
  vi.restoreAllMocks();
});

async function mailbox(address?: string) {
  const items = await Promise.all((await readdir(directory)).filter(name => name.endsWith(".json")).map(async name =>
    JSON.parse(await readFile(join(directory, name), "utf8")) as Email,
  ));
  return items.filter(item => !address || item.to === address);
}

function keyFor(email: Email, label: string) {
  const entry = email.text.split("\n").find(line => line.startsWith(label + ": "));
  expect(entry).toBeDefined();
  return new URL(entry!.slice(label.length + 2)).pathname.split("/").at(-1)!;
}

async function recipient(name: string, verified = true) {
  const address = `${name}@alert-fixture.example`;
  addresses.push(address);
  expect(await addAlertRecipient(workspace.id, address)).toBe("added");
  const [invite] = await mailbox(address);
  const key = keyFor(invite!, "Confirm alerts");
  if (verified) expect(await followAlertLink(key)).toBe("confirm");
  return { address, key };
}

const record = (value: string): Reading => ({ type: "records", values: [value] });

async function open(domain: string, signal: Signal, urgency: Urgency, runId?: string) {
  const site = await watchSite(workspace.id, domain);
  const candidates = await db().select().from(monitors).where(eq(monitors.siteId, site!.id));
  const monitor = candidates.find(row => row.kind === (signal === "certificate" ? "certificate" : "records"))!;
  const before = record(signal === "mx" ? "10 old.example" : "old");
  const after = signal === "certificate" ? {
    type: "certificate" as const, validFrom: now().toISOString(), validTo: new Date(time + 7 * 86_400_000).toISOString(), problem: null,
  } : record(signal === "mx" ? "10 new.example" : "new");
  const issue = await newIssue({ workspaceId: workspace.id, monitorId: monitor.id, signal, before, after, openedAt: now(), urgency });
  await addChange({
    workspaceId: workspace.id, monitorId: monitor.id, issueId: issue.id, before, after, urgency, runId, occurredAt: now(),
    kind: signal === "certificate" ? "reminder" : "opened",
    milestone: signal === "certificate" ? 7 : undefined,
  });
  return issue;
}

async function fixed(issue: Awaited<ReturnType<typeof open>>) {
  await updateIssue(workspace.id, issue.id, { closedAt: now(), closedAs: "fixed" });
  await addChange({
    workspaceId: workspace.id, monitorId: issue.monitorId, issueId: issue.id, urgency: issue.urgency, kind: "fixed",
    before: issue.after, after: issue.before, occurredAt: now(),
  });
}

it("sends one alert per confirmed recipient, groups the same site and mail kind, and sends one fix", async () => {
  const a = await recipient("owner");
  const b = await recipient("ops");
  const unverified = await recipient("pending", false);
  await addSites(workspace.id, "alpha.example");
  const [run] = await db().insert(watchRuns).values({ startedAt: now(), finishedAt: now(), state: "ready" }).returning();
  const mx = await open("alpha.example", "mx", "now", run!.id);
  await db().insert(observations).values({
    workspaceId: workspace.id, monitorId: mx.monitorId, signal: "ns", value: record("ns.cloudflare.com"), firstSeen: now(), lastSeen: now(),
  });
  await open("alpha.example", "dmarc", "this_week", run!.id);
  const results = await Promise.all([queueWatchAlerts(), queueWatchAlerts()]);
  expect(results.sort()).toEqual([0, 2]);
  expect(await retryMessages()).toBe(2);
  for (const address of [a.address, b.address]) {
    const [only] = (await mailbox(address)).filter(item => item.subject.startsWith("Urgent:"));
    expect(only?.subject).toBe("Urgent: alpha.example");
    expect(only?.text).toContain("DMARC records changed");
    expect(only?.html).toContain("Before: 10 old.example");
    expect(only?.html).toContain("Now: 10 new.example");
    expect(only?.text).toContain("What to do");
    expect(only?.text).toContain("sign in to Cloudflare");
  }
  expect((await mailbox(unverified.address)).map(item => item.subject)).toEqual(["Confirm your Mettles alerts"]);
  expect(await queueWatchAlerts()).toBe(0);
  time += minute;
  await fixed(mx);
  expect(await queueWatchAlerts()).toBe(2);
  expect(await retryMessages()).toBe(2);
  expect((await mailbox(a.address)).filter(item => item.subject === "Fixed: alpha.example")).toMatchObject([{
    text: expect.stringContaining("Mail is going to the right server again"),
  }]);
  expect(await queueWatchAlerts()).toBe(0);
});

it("queues one digest per recipient when 40 sites change in the same tick", async () => {
  const a = await recipient("digest-a");
  const b = await recipient("digest-b");
  const domains = Array.from({ length: 40 }, (_, index) => `digest-${index}.example`);
  await addSites(workspace.id, domains.join("\n"));
  const [run] = await db().insert(watchRuns).values({ startedAt: now(), finishedAt: now(), state: "ready" }).returning();
  for (const domain of domains) await open(domain, "mx", "now", run!.id);
  expect(await queueWatchAlerts()).toBe(2);
  expect(await retryMessages()).toBe(2);
  for (const address of [a.address, b.address]) {
    const delivered = (await mailbox(address)).filter(item => item.subject.startsWith("Urgent:"));
    expect(delivered).toHaveLength(1);
    for (const domain of domains) expect(delivered[0]?.text).toContain(domain);
  }
});

it("holds weekly alerts overnight across a clock change and delivers urgent alerts immediately", async () => {
  const { address } = await recipient("quiet");
  await db().update(workspaces).set({ timeZone: "America/New_York" }).where(eq(workspaces.id, workspace.id));
  await updateAlertSettings(workspace.id, { enabled: alertKind.options.filter(kind => kind !== "security"), from: "21:00", until: "07:00" });
  await addSites(workspace.id, "alpha.example\nbeta.example\ngamma.example");
  await open("alpha.example", "dmarc", "this_week");
  await open("beta.example", "certificate", "this_week");
  await open("gamma.example", "mx", "now");
  expect(await queueWatchAlerts()).toBe(1);
  expect(await retryMessages()).toBe(1);
  const zone = { timeZone: "America/New_York", quietStart: 21 * 60, quietEnd: 7 * 60 };
  for (const repeated of ["2030-11-03T05:15:00Z", "2030-11-03T06:15:00Z"]) {
    time = Date.parse(repeated);
    expect(quietNow(zone, now())).toBe(true);
    expect(await queueWatchAlerts()).toBe(0);
  }
  time = Date.parse("2030-11-03T12:00:00Z");
  expect(quietNow(zone, now())).toBe(false);
  expect(await queueWatchAlerts()).toBe(1);
  expect(await retryMessages()).toBe(1);
  const weekly = (await mailbox(address)).filter(item => item.subject.startsWith("Fix this week:"));
  expect(weekly).toHaveLength(1);
  expect(weekly[0]?.text).toContain("The certificate expires in 7 days");
  expect(weekly[0]?.text).toContain("alpha.example");
  expect(weekly[0]?.text).toContain("beta.example");
});

it("does not send a recovery for a problem that was held and resolved before any alert was sent", async () => {
  const { address } = await recipient("resolved-in-quiet");
  await db().update(workspaces).set({ timeZone: "America/New_York" }).where(eq(workspaces.id, workspace.id));
  await updateAlertSettings(workspace.id, { enabled: ["mail_dns"], from: "21:00", until: "07:00" });
  await addSites(workspace.id, "alpha.example");
  const issue = await open("alpha.example", "dmarc", "this_week");
  expect(await queueWatchAlerts()).toBe(0);
  time += minute;
  await fixed(issue);
  time = Date.parse("2030-11-03T12:00:00Z");
  expect(await queueWatchAlerts()).toBe(0);
  expect(await retryMessages()).toBe(0);
  expect((await mailbox(address)).map(item => item.subject)).toEqual(["Confirm your Mettles alerts"]);
});

it("retries a failed send and keeps the same delivery key through an accepted send followed by a crash", async () => {
  const { address } = await recipient("retry");
  await addSites(workspace.id, "alpha.example");
  await open("alpha.example", "mx", "now");
  expect(await queueWatchAlerts()).toBe(1);
  const [message] = (await db().select().from(messages).where(eq(messages.destination, address))).filter(row => row.kind === "alert");
  send.mockRejectedValueOnce(new Error("temporary fixture failure"));
  expect(await deliverEmail(message!.key)).toBe(true);
  expect((await mailbox(address))).toHaveLength(1);
  time += minute;
  const claimed = await claimMessage(now(), message!.key);
  expect(claimed?.tries).toBe(2);
  const accepted = JSON.parse(unseal(`email:${claimed!.key}`, claimed!.payload!)) as Email;
  await sink.send(claimed!.key, accepted);
  // The process stopped after the provider accepted the message but before finishMessage.
  time += minute;
  expect((await Promise.all([deliverEmail(message!.key), deliverEmail(message!.key)])).sort()).toEqual([false, true]);
  expect((await mailbox(address)).filter(item => item.subject === "Urgent: alpha.example")).toHaveLength(1);
  expect(await queueWatchAlerts()).toBe(0);
});

it("scopes expected and stop actions to the same email and sends test mail to confirmed addresses only", async () => {
  const verified = await recipient("scoped");
  const pending = await recipient("not-confirmed", false);
  expect(await alertLinkPurpose(pending.key)).toBe("confirm");
  expect((await recipientsFor(workspace.id)).find(row => row.address === pending.address)?.confirmedAt).toBeNull();
  expect(await sendTestAlerts(workspace.id)).toBe(1);

  await addSites(workspace.id, "alpha.example\nbeta.example");
  const first = await open("alpha.example", "mx", "now");
  const second = await open("beta.example", "mx", "now");
  expect(await queueWatchAlerts()).toBe(2);
  await retryMessages();
  const email = (await mailbox(verified.address)).find(item => item.subject === "Urgent: alpha.example")!;
  const expected = keyFor(email, "This was expected");
  const stop = keyFor(email, "Stop these alerts");
  expect(await alertLinkPurpose(expected)).toBe("expected");
  expect(await followAlertLink(expected)).toBe("expected");
  expect(await followAlertLink(expected)).toBeNull();
  const { issueFor } = await import("../watching/repo-history");
  expect(await issueFor(workspace.id, first.id)).toMatchObject({ closedAs: "expected" });
  expect(await issueFor(workspace.id, second.id)).toMatchObject({ closedAt: null });
  expect(await followAlertLink(stop)).toBe("stop");
  expect(await recipientsFor(workspace.id)).toMatchObject([{ address: pending.address, confirmedAt: null }]);
  expect(await sendTestAlerts(workspace.id)).toBe(0);
});

it("keeps the issue visible when its alert kind is disabled", async () => {
  await recipient("mute");
  await updateAlertSettings(workspace.id, { enabled: ["certificate"], from: "", until: "" });
  await addSites(workspace.id, "alpha.example");
  const issue = await open("alpha.example", "mx", "now");
  expect(await queueWatchAlerts()).toBe(0);
  const { issueFor } = await import("../watching/repo-history");
  expect(await issueFor(workspace.id, issue.id)).toMatchObject({ closedAt: null });
});

it("combines a held recovery and a held new issue into one quiet-hours email", async () => {
  const { address } = await recipient("held-together");
  await db().update(workspaces).set({ timeZone: "America/New_York" }).where(eq(workspaces.id, workspace.id));
  await updateAlertSettings(workspace.id, { enabled: ["mail_dns"], from: "21:00", until: "07:00" });
  await addSites(workspace.id, "alpha.example\nbeta.example");
  const ongoing = await open("alpha.example", "mx", "now");
  expect(await queueWatchAlerts()).toBe(1);
  expect(await retryMessages()).toBe(1);
  time += minute;
  await fixed(ongoing);
  await open("beta.example", "dmarc", "this_week");
  expect(await queueWatchAlerts()).toBe(0);
  time = Date.parse("2030-11-03T12:00:00Z");
  expect(await queueWatchAlerts()).toBe(1);
  expect(await retryMessages()).toBe(1);
  const weekly = (await mailbox(address)).filter(item => item.subject.startsWith("Fix this week:"));
  expect(weekly).toHaveLength(1);
  expect(weekly[0]?.text).toContain("Mail is going to the right server again");
  expect(weekly[0]?.text).toContain("DMARC records changed");
});

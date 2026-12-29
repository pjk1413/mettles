import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, it } from "vitest";
import { watchWorkspace } from "../../../../tests/setup/watch-workspace";
import { followAlertLink } from "../alerts";
import { addRecipient, confirmRecipient } from "../alerts/repo";
import { workspaceUsage } from "../billing";
import { messages } from "../outbox/schema";
import { checkDigest, db, now, resetClock, setClock, unseal } from "../providers";
import { addSites } from "../sites";
import { sites } from "../sites/schema";
import { pauseSite, purgeWatchHistory } from "../watching";
import { workspaces } from "../workspaces/schema";
import { changeJobAddress, createJob, editJob, jobDetail, pauseJobAlerts, pingJob, removeJob, watchJobs, workspaceJobs } from "./index";
import { checkIns, jobs } from "./schema";
import { minute } from "./service-schedule";

const address = "job-fixture@example.test";
const settings = { name: "Nightly backup", siteId: "", frequency: "daily", time: "02:00", weekday: 1, monthDay: 31, grace: 30 };
let at: Date;
let spaces: Awaited<ReturnType<typeof watchWorkspace>>[];
let workspaceId: string;

async function paid() {
  const space = await watchWorkspace();
  spaces.push(space);
  return space.id;
}
const outbox = () => db().select().from(messages).where(eq(messages.destination, address));
const advance = (iso: string) => { at = new Date(iso); };

async function create(input = settings) {
  const result = await createJob(workspaceId, input);
  if (result.state !== "created") throw new Error("Could not set up job fixture.");
  return result;
}

beforeEach(async () => {
  spaces = [];
  advance("2040-01-01T02:00:00Z");
  setClock(() => at);
  workspaceId = await paid();
  const recipient = await addRecipient(workspaceId, address, now());
  await confirmRecipient(workspaceId, recipient.id, now());
});
afterEach(async () => {
  await Promise.all(spaces.map(space => space.remove()));
  await db().delete(messages).where(eq(messages.destination, address));
  resetClock();
});

it("scopes management, serializes the plan limit and never reads back the full key", async () => {
  const other = await paid();
  await addSites(other, "alpha.example");
  const [site] = await db().select().from(sites).where(eq(sites.workspaceId, other));
  expect(await createJob(workspaceId, { ...settings, siteId: site!.id })).toEqual({ state: "site" });
  expect(await createJob(workspaceId, { ...settings, name: "bad\u0000name" })).toEqual({ state: "invalid" });
  const results = await Promise.all(Array.from({ length: 6 }, (_, index) => createJob(workspaceId, { ...settings, name: `Job ${index}` })));
  const created = results.filter(result => result.state === "created");
  expect(created).toHaveLength(5);
  expect(results.filter(result => result.state === "limit")).toEqual([{ state: "limit", limit: 5 }]);
  expect((await workspaceUsage(workspaceId)).jobs).toBe(5);
  const { jobId, key } = created[0]!;
  const [stored] = await db().select().from(jobs).where(eq(jobs.id, jobId));
  expect(stored).toMatchObject({ keyDigest: checkDigest("job-ping", key), keyStart: key.slice(0, 8) });
  const view = await jobDetail(workspaceId, jobId);
  expect(view?.job.keyStart).toBe(key.slice(0, 8));
  expect(JSON.stringify(view)).not.toContain(key);
  expect(JSON.stringify(view)).not.toContain(stored!.keyDigest);
  expect(await jobDetail(other, jobId)).toBeNull();
  expect(await editJob(other, jobId, settings)).toBe("missing");
  expect(await changeJobAddress(other, jobId)).toBeNull();
  expect(await pauseJobAlerts(other, jobId, true)).toBe(false);
  expect(await removeJob(other, jobId)).toBe(false);
  expect(await editJob(workspaceId, jobId, { ...settings, name: "Changed" })).toBe("saved");
  expect((await jobDetail(workspaceId, jobId))?.job.name).toBe("Changed");
});

it("rejects unknown keys, caps parallel pings and immediately invalidates rotated and deleted addresses", async () => {
  const { key, jobId } = await create();
  const unknown = key[0] === "Z" ? "Y" + key.slice(1) : "Z" + key.slice(1);
  expect(await pingJob(unknown)).toBe("missing");
  expect(await db().select().from(checkIns).where(eq(checkIns.jobId, jobId))).toEqual([]);
  const responses = await Promise.all(Array.from({ length: 12 }, () => pingJob(key)));
  expect(responses.filter(result => result === "ok")).toHaveLength(10);
  expect(responses.filter(result => result === "limited")).toHaveLength(2);
  advance("2040-01-01T02:01:00Z");
  expect(await pingJob(key)).toBe("ok");
  const replacement = await changeJobAddress(workspaceId, jobId);
  expect(replacement).not.toEqual(key);
  expect(await pingJob(key)).toBe("missing");
  expect(await pingJob(replacement!)).toBe("ok");
  expect(await removeJob(workspaceId, jobId)).toBe(true);
  expect(await pingJob(replacement!)).toBe("missing");
  expect(await db().select().from(checkIns).where(eq(checkIns.jobId, jobId))).toEqual([]);
});

it("waits for a first ping and the grace deadline, queues one alert, and closes on the next check-in", async () => {
  const { key, jobId } = await create();
  advance("2040-01-02T02:31:00Z");
  expect(await watchJobs()).toBe(0);
  expect(await outbox()).toEqual([]);
  expect(await pingJob(key)).toBe("ok");
  advance("2040-01-03T01:45:00Z");
  expect(await pingJob(key)).toBe("ok");
  advance("2040-01-03T02:30:00Z");
  expect(await watchJobs()).toBe(0);
  expect(await outbox()).toEqual([]);

  advance("2040-01-04T02:29:59Z");
  expect(await watchJobs()).toBe(0);
  advance("2040-01-04T02:30:00Z");
  expect(await watchJobs()).toBe(1);
  expect(await watchJobs()).toBe(0);
  const result = await jobDetail(workspaceId, jobId);
  expect(result?.job).toMatchObject({ lateDueAt: new Date("2040-01-04T02:00Z") });
  expect(result?.runs[0]).toMatchObject({ dueAt: new Date("2040-01-04T02:00Z"), checkedAt: null, missedAt: now() });
  const queued = await outbox();
  expect(queued).toHaveLength(1);
  const mail = JSON.parse(unseal(`email:${queued[0]!.key}`, queued[0]!.payload!));
  expect(mail).toMatchObject({ subject: "Urgent: Nightly backup" });
  expect(mail.text).toContain("Open this job");
  expect(mail.text).not.toContain(key);

  advance("2040-01-05T02:31:00Z");
  expect(await watchJobs()).toBe(0);
  expect(await outbox()).toHaveLength(1);
  expect(await pingJob(key)).toBe("ok");
  expect((await jobDetail(workspaceId, jobId))?.job.lateDueAt).toBeNull();
});

it("reschedules after a zone change, keeps recording while paused, and starts fresh after recovery", async () => {
  const { key, jobId } = await create();
  await pingJob(key);
  advance("2040-01-01T18:00:00Z");
  await db().update(workspaces).set({ timeZone: "America/Chicago" }).where(eq(workspaces.id, workspaceId));
  expect(await watchJobs()).toBe(0);
  expect((await jobDetail(workspaceId, jobId))?.job.nextDueAt).toEqual(new Date("2040-01-02T08:00:00Z"));
  expect(await pauseJobAlerts(workspaceId, jobId, true)).toBe(true);
  advance("2040-01-02T08:30:00Z");
  expect(await watchJobs()).toBe(1);
  expect(await outbox()).toEqual([]);
  advance("2040-01-02T08:45:00Z");
  expect(await pingJob(key)).toBe("ok");
  expect((await jobDetail(workspaceId, jobId))?.runs[0]).toMatchObject({ checkedAt: now() });
  expect(await pauseJobAlerts(workspaceId, jobId, false)).toBe(true);
  advance("2040-01-03T08:30:00Z");
  expect(await watchJobs()).toBe(1);
  expect(await outbox()).toHaveLength(1);
});

it("keeps scheduled outcomes in the run strip when there are many extra check-ins", async () => {
  const { key, jobId } = await create();
  await pingJob(key);
  advance("2040-01-02T02:30:00Z");
  await watchJobs();
  advance("2040-01-02T03:00:00Z");
  await pingJob(key);
  for (const time of ["2040-01-02T04:00:00Z", "2040-01-02T04:01:00Z"]) {
    advance(time);
    const pings = await Promise.all(Array.from({ length: 10 }, () => pingJob(key)));
    expect(pings.every(result => result === "ok")).toBe(true);
  }
  expect((await jobDetail(workspaceId, jobId))?.runs.every(run => run.dueAt === null)).toBe(true);
  expect((await workspaceJobs(workspaceId))[0]?.runs).toMatchObject([
    { dueAt: new Date("2040-01-02T02:00Z"), missedAt: new Date("2040-01-02T02:30Z") },
    { dueAt: new Date("2040-01-01T02:00Z"), missedAt: null },
  ]);
});

it("accepts check-ins but does not open a late issue when the attached site is paused", async () => {
  await addSites(workspaceId, "alpha.example");
  const [site] = await db().select().from(sites).where(eq(sites.workspaceId, workspaceId));
  const { key, jobId } = await create({ ...settings, siteId: site!.id });
  await pingJob(key);
  expect(await pauseSite(workspaceId, "alpha.example", true)).toBe(true);
  advance("2040-01-02T02:30:00Z");
  expect(await watchJobs()).toBe(0);
  expect(await outbox()).toEqual([]);
  expect((await jobDetail(workspaceId, jobId))?.job.lateDueAt).toBeNull();
  expect(await pingJob(key)).toBe("ok");
  expect((await jobDetail(workspaceId, jobId))?.job.lastCheckInAt).toEqual(now());
});

it("trims older activity with the plan but retains the last fourteen scheduled outcomes", async () => {
  const { jobId } = await create();
  const old = new Date("2039-01-01T00:00Z");
  await db().insert(checkIns).values([
    ...Array.from({ length: 16 }, (_, index) => {
      const date = new Date(old.getTime() + index * 86_400_000);
      return { jobId, workspaceId, dueAt: date, checkedAt: date, recordedAt: date };
    }),
    { jobId, workspaceId, checkedAt: old, recordedAt: old },
  ]);
  expect(await purgeWatchHistory()).toBe(3);
  expect((await workspaceJobs(workspaceId))[0]?.runs).toHaveLength(14);
  const rows = await db().select().from(checkIns).where(eq(checkIns.jobId, jobId));
  expect(rows).toHaveLength(14);
  expect(rows.every(row => row.dueAt && row.dueAt > new Date("2039-01-02T00:00Z"))).toBe(true);
});

it("uses a fresh check-in to clear an overdue job even when the worker still has old runs to catch up", async () => {
  const { key, jobId } = await create({ ...settings, frequency: "hourly" });
  await pingJob(key);
  advance("2040-01-02T03:30:00Z");
  expect(await watchJobs()).toBe(1);
  expect((await jobDetail(workspaceId, jobId))?.runs).toHaveLength(14);
  advance("2040-01-02T03:32:00Z");
  expect(await pingJob(key)).toBe("ok");
  advance("2040-01-02T03:35:00Z");
  expect(await watchJobs()).toBe(0);
  expect((await jobDetail(workspaceId, jobId))?.job).toMatchObject({
    lateDueAt: null, nextDueAt: new Date("2040-01-02T05:00Z"),
  });
  expect(await outbox()).toHaveLength(1);
});

it("retains a late run when its check-in beats the overdue sweep", async () => {
  advance("2040-01-01T12:00:00Z");
  const { key, jobId } = await create({ ...settings, frequency: "hourly", time: "00:00", grace: 5 });
  expect(await pingJob(key)).toBe("ok");
  advance("2040-01-01T13:06:00Z");
  expect(await pingJob(key)).toBe("ok");
  expect(await watchJobs()).toBe(0);
  const [late] = (await workspaceJobs(workspaceId))[0]!.runs;
  expect(late).toMatchObject({
    dueAt: new Date("2040-01-01T13:00:00Z"), checkedAt: now(), missedAt: new Date("2040-01-01T13:05:00Z"),
  });
  const detail = await jobDetail(workspaceId, jobId);
  expect(detail?.job).toMatchObject({ nextDueAt: new Date("2040-01-01T14:00:00Z"), lateDueAt: null });
  expect(await outbox()).toHaveLength(0);
  advance("2040-01-01T14:05:00Z");
  expect(await watchJobs()).toBe(1);
  expect(await watchJobs()).toBe(0);
  expect(await outbox()).toHaveLength(1);
});

it("lets a signed-out job alert recipient stop their own emails while another recipient stays subscribed", async () => {
  const second = await addRecipient(workspaceId, "second-job-fixture@example.test", now());
  await confirmRecipient(workspaceId, second.id, now());
  const { key } = await create();
  await pingJob(key);
  advance("2040-01-02T02:30:00Z");
  expect(await watchJobs()).toBe(1);
  const [notice] = await outbox();
  const mail = JSON.parse(unseal(`email:${notice!.key}`, notice!.payload!)) as { text: string };
  const href = mail.text.match(/^Stop these alerts: (\S+)$/mu)?.[1];
  expect(href).toBeTruthy();
  expect(await followAlertLink(new URL(href!).pathname.split("/").at(-1)!)).toBe("stop");
  await pingJob(key);
  advance("2040-01-03T02:31:00Z");
  expect(await watchJobs()).toBe(1);
  const first = await outbox();
  expect(first).toHaveLength(1);
  expect(first[0]?.payload).toBeNull();
  const remaining = await db().select().from(messages).where(eq(messages.destination, "second-job-fixture@example.test"));
  expect(remaining.filter(row => row.payload)).toHaveLength(1);
});

it("preserves the latest fourteen missed occurrences when the worker has been delayed longer", async () => {
  advance("2040-01-01T12:00:00Z");
  const { key } = await create({ ...settings, frequency: "hourly", time: "00:00", grace: 5 });
  expect(await pingJob(key)).toBe("ok");
  advance("2040-01-02T12:06:00Z");
  expect(await pingJob(key)).toBe("ok");
  const [summary] = await workspaceJobs(workspaceId);
  const newest = Date.parse("2040-01-02T12:00:00Z");
  expect(summary?.runs.map(run => run.dueAt?.getTime())).toEqual(
    Array.from({ length: 14 }, (_, index) => newest - index * 60 * minute),
  );
  expect(summary?.runs[0]).toMatchObject({ checkedAt: now(), missedAt: new Date(newest + 5 * minute) });
});

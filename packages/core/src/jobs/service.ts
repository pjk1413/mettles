import { randomBytes } from "node:crypto";
import { z } from "zod";
import { addWithinLimit, PlanLimitError, workspaceUsage } from "../billing";
import { cancelPendingJobAlerts } from "../outbox";
import { checkDigest, now } from "../providers";
import { inWorkspaceTransaction } from "../workspaces";
import { deleteJob, insertJob, jobsFor, jobTimeZone, ownJob, recentRuns, siteBelongsTo, updateJob, type Job } from "./repo";
import { rebaseJobDue } from "./service-schedule";
import { jobInput, type JobInput, type JobSchedule } from "./types";

const idInput = z.uuid();

function newKey() {
  const key = randomBytes(32).toString("base64url");
  return { key, values: { keyDigest: checkDigest("job-ping", key), keyStart: key.slice(0, 8) } };
}

function scheduleFor({ frequency, time, weekday, monthDay }: JobInput): JobSchedule {
  return { frequency, time, weekday, monthDay };
}

function settingValues({ name, siteId, grace }: JobInput, schedule: JobSchedule) {
  return { name, siteId: siteId || null, grace, schedule };
}

function publicJob({ id, name, siteId, schedule, grace, keyStart, createdAt, alertsPausedAt, lastCheckInAt, nextDueAt, lateDueAt }: Job) {
  return { id, name, siteId, schedule, grace, keyStart, createdAt, alertsPausedAt, lastCheckInAt, nextDueAt, lateDueAt };
}

export async function createJob(workspaceId: string, input: unknown) {
  const parsed = jobInput.safeParse(input);
  if (!parsed.success) return { state: "invalid" as const };
  const settings = parsed.data;
  try {
    return await addWithinLimit(workspaceId, "jobs", async id => (await workspaceUsage(id)).jobs, async id => {
      if (settings.siteId && !await siteBelongsTo(id, settings.siteId)) return { state: "site" as const };
      const token = newKey();
      const jobId = await insertJob({ workspaceId: id, createdAt: now(), scheduledZone: await jobTimeZone(id),
        ...settingValues(settings, scheduleFor(settings)), ...token.values });
      return { state: "created" as const, jobId, key: token.key };
    });
  } catch (error) {
    if (error instanceof PlanLimitError) return { state: "limit" as const, limit: error.limit };
    throw error;
  }
}

export async function editJob(workspaceId: string, jobId: string, input: unknown) {
  if (!idInput.safeParse(jobId).success) return "missing";
  const parsed = jobInput.safeParse(input);
  if (!parsed.success) return "invalid";
  const settings = parsed.data;
  return inWorkspaceTransaction(workspaceId, async workspace => {
    const job = await ownJob(workspaceId, jobId, true);
    if (!job) return "missing";
    if (settings.siteId && !await siteBelongsTo(workspaceId, settings.siteId)) return "site";
    const schedule = scheduleFor(settings);
    const prior = job.schedule;
    const changed = schedule.frequency !== prior.frequency || schedule.time !== prior.time ||
      (schedule.frequency === "weekly" && schedule.weekday !== prior.weekday) ||
      (schedule.frequency === "monthly" && schedule.monthDay !== prior.monthDay) || job.scheduledZone !== workspace.timeZone;
    const values = settingValues(settings, schedule);
    if (changed && job.lastCheckInAt) {
      await cancelPendingJobAlerts(job.id);
      await updateJob(job, { ...values, scheduledZone: workspace.timeZone, lateDueAt: null,
        nextDueAt: rebaseJobDue(schedule, workspace.timeZone, job.lastCheckInAt, now()) });
    } else {
      await updateJob(job, { ...values, scheduledZone: workspace.timeZone });
    }
    return "saved";
  });
}

export function changeJobAddress(workspaceId: string, jobId: string) {
  if (!idInput.safeParse(jobId).success) return null;
  return inWorkspaceTransaction(workspaceId, async () => {
    const job = await ownJob(workspaceId, jobId, true);
    if (!job) return null;
    const token = newKey();
    await updateJob(job, { ...token.values, rateCount: 0, rateSince: null });
    return token.key;
  });
}

export function pauseJobAlerts(workspaceId: string, jobId: string, paused: boolean) {
  if (!idInput.safeParse(jobId).success) return false;
  return inWorkspaceTransaction(workspaceId, async () => {
    const job = await ownJob(workspaceId, jobId, true);
    if (!job) return false;
    if (paused) await cancelPendingJobAlerts(job.id);
    await updateJob(job, { alertsPausedAt: paused ? job.alertsPausedAt ?? now() : null });
    return true;
  });
}

export function removeJob(workspaceId: string, jobId: string) {
  if (!idInput.safeParse(jobId).success) return false;
  return inWorkspaceTransaction(workspaceId, async () => {
    if (!await deleteJob(workspaceId, jobId)) return false;
    await cancelPendingJobAlerts(jobId);
    return true;
  });
}

export async function jobDetail(workspaceId: string, jobId: string) {
  if (!idInput.safeParse(jobId).success) return null;
  const job = await ownJob(workspaceId, jobId);
  if (!job) return null;
  const [runs, timeZone] = await Promise.all([recentRuns(workspaceId, jobId), jobTimeZone(workspaceId)]);
  return { job: publicJob(job), runs, timeZone };
}

export async function jobSummaries(workspaceId: string, siteId?: string) {
  const rows = await jobsFor(workspaceId, siteId);
  return rows.map(({ job, domain, timeZone }) => ({ job: publicJob(job), domain, timeZone }));
}

export async function workspaceJobs(workspaceId: string) {
  const rows = await jobSummaries(workspaceId);
  return Promise.all(rows.map(async row => ({ ...row, runs: await recentRuns(workspaceId, row.job.id, true) })));
}

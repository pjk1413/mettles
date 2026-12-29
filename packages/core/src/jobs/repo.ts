import { and, asc, desc, eq, isNotNull, lte, ne, or, sql } from "drizzle-orm";
import { subscriptions, workingThrough } from "../billing/schema";
import { db } from "../providers";
import { sites } from "../sites/schema";
import { workspaces } from "../workspaces/schema";
import { checkIns, jobs } from "./schema";

export type Job = typeof jobs.$inferSelect;
export type JobRun = typeof checkIns.$inferSelect;
type JobPatch = Partial<Omit<typeof jobs.$inferInsert, "id" | "workspaceId" | "createdAt">>;

export async function insertJob(input: typeof jobs.$inferInsert) {
  const [row] = await db().insert(jobs).values(input).returning({ id: jobs.id });
  return row!.id;
}

export async function siteBelongsTo(workspaceId: string, siteId: string) {
  const rows = await db().select({ id: sites.id }).from(sites)
    .where(and(eq(sites.workspaceId, workspaceId), eq(sites.id, siteId)));
  return rows.length === 1;
}

export async function jobSitePaused(workspaceId: string, siteId: string) {
  const [site] = await db().select({ pausedAt: sites.pausedAt }).from(sites)
    .where(and(eq(sites.workspaceId, workspaceId), eq(sites.id, siteId)));
  return Boolean(site?.pausedAt);
}

export async function jobSiteDomain(workspaceId: string, siteId: string) {
  const [site] = await db().select({ domain: sites.domain }).from(sites)
    .where(and(eq(sites.workspaceId, workspaceId), eq(sites.id, siteId)));
  return site?.domain ?? null;
}

export async function jobTimeZone(workspaceId: string) {
  const [row] = await db().select({ zone: workspaces.timeZone }).from(workspaces).where(eq(workspaces.id, workspaceId));
  return row!.zone;
}

export async function ownJob(workspaceId: string, jobId: string, lock = false) {
  const query = db().select().from(jobs).where(and(eq(jobs.workspaceId, workspaceId), eq(jobs.id, jobId)));
  const [row] = lock ? await query.for("update") : await query;
  return row;
}

export async function jobForPing(digest: string) {
  const [workspace] = await db().select({ id: workspaces.id, zone: workspaces.timeZone }).from(jobs)
    .innerJoin(workspaces, eq(workspaces.id, jobs.workspaceId))
    .where(eq(jobs.keyDigest, digest)).for("key share", { of: workspaces });
  if (!workspace) return undefined;
  const [job] = await db().select().from(jobs)
    .where(and(eq(jobs.keyDigest, digest), eq(jobs.workspaceId, workspace.id))).for("update");
  return job ? { job, zone: workspace.zone } : undefined;
}

export async function updateJob(job: Pick<Job, "id" | "workspaceId">, values: JobPatch) {
  await db().update(jobs).set(values).where(and(eq(jobs.id, job.id), eq(jobs.workspaceId, job.workspaceId)));
}

export async function deleteJob(workspaceId: string, jobId: string) {
  const rows = await db().delete(jobs).where(and(eq(jobs.workspaceId, workspaceId), eq(jobs.id, jobId)))
    .returning({ id: jobs.id });
  return rows.length === 1;
}

export function jobsFor(workspaceId: string, siteId?: string) {
  return db().select({ job: jobs, domain: sites.domain, timeZone: workspaces.timeZone }).from(jobs)
    .innerJoin(workspaces, eq(workspaces.id, jobs.workspaceId))
    .leftJoin(sites, and(eq(jobs.siteId, sites.id), eq(jobs.workspaceId, sites.workspaceId)))
    .where(and(eq(jobs.workspaceId, workspaceId), siteId ? eq(jobs.siteId, siteId) : undefined))
    .orderBy(asc(jobs.name), asc(jobs.id));
}

export function recentRuns(workspaceId: string, jobId: string, scheduledOnly = false) {
  return db().select().from(checkIns)
    .where(and(eq(checkIns.workspaceId, workspaceId), eq(checkIns.jobId, jobId), scheduledOnly ? isNotNull(checkIns.dueAt) : undefined))
    .orderBy(desc(scheduledOnly ? checkIns.dueAt : checkIns.recordedAt), desc(checkIns.id)).limit(14);
}

export async function recordRun(input: typeof checkIns.$inferInsert) {
  await db().insert(checkIns).values(input).onConflictDoUpdate({
    target: [checkIns.jobId, checkIns.dueAt],
    set: { checkedAt: sql`coalesce(${checkIns.checkedAt}, excluded.checked_at)` },
    setWhere: eq(checkIns.workspaceId, input.workspaceId),
  });
}

export function dueJobs(at: Date) {
  return db().select({ id: jobs.id, workspaceId: jobs.workspaceId }).from(jobs)
    .innerJoin(workspaces, eq(workspaces.id, jobs.workspaceId))
    .innerJoin(subscriptions, eq(subscriptions.workspaceId, jobs.workspaceId))
    .where(and(workingThrough(at), isNotNull(jobs.nextDueAt), or(
      and(lte(jobs.nextDueAt, at), sql`${jobs.nextDueAt} + ${jobs.grace} * interval '1 minute' <= ${at.toISOString()}::timestamptz`),
      ne(jobs.scheduledZone, workspaces.timeZone),
    ))).orderBy(asc(jobs.nextDueAt), asc(jobs.id)).limit(200);
}

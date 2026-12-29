import { isDeepStrictEqual } from "node:util";
import { and, desc, eq, isNotNull, isNull, lt, lte, notInArray, or, sql } from "drizzle-orm";
import { subscriptions, workingThrough } from "../billing/schema";
import { formTests } from "../forms/schema";
import { checkIns } from "../jobs/schema";
import { db, now } from "../providers";
import { workspaces } from "../workspaces/schema";
import { baselines, changes, issues, observations } from "./schema";
import type { Reading, Signal } from "./types";

export async function recordObservation(workspaceId: string, monitorId: string, signal: Signal, value: Reading | null, at: Date) {
  const [previous] = await db().select().from(observations)
    .where(and(eq(observations.workspaceId, workspaceId), eq(observations.monitorId, monitorId), eq(observations.signal, signal)))
    .orderBy(desc(observations.lastSeen)).limit(1);
  if (previous && isDeepStrictEqual(previous.value, value)) {
    await db().update(observations).set({ lastSeen: at })
      .where(and(eq(observations.workspaceId, workspaceId), eq(observations.id, previous.id)));
  } else {
    await db().insert(observations).values({ workspaceId, monitorId, signal, value, firstSeen: at, lastSeen: at });
  }
}

export async function baselineFor(workspaceId: string, monitorId: string, signal: Signal) {
  const [row] = await db().select().from(baselines).where(and(
    eq(baselines.workspaceId, workspaceId), eq(baselines.monitorId, monitorId), eq(baselines.signal, signal),
  ));
  return row;
}

type Baseline = typeof baselines.$inferInsert;
export async function saveBaseline(row: Baseline) {
  const { workspaceId, value, firstSeen, candidate, candidateAt, expectedIssueId } = row;
  await db().insert(baselines).values(row).onConflictDoUpdate({
    target: [baselines.monitorId, baselines.signal],
    set: { value, firstSeen, candidate, candidateAt, expectedIssueId },
    setWhere: eq(baselines.workspaceId, workspaceId),
  });
}

export type WatchIssue = typeof issues.$inferSelect;

export async function openIssueFor(workspaceId: string, monitorId: string, signal: Signal) {
  const [row] = await db().select().from(issues).where(and(
    eq(issues.workspaceId, workspaceId), eq(issues.monitorId, monitorId), eq(issues.signal, signal), isNull(issues.closedAt),
  ));
  return row;
}

export async function issueFor(workspaceId: string, id: string) {
  const [row] = await db().select().from(issues).where(and(eq(issues.workspaceId, workspaceId), eq(issues.id, id)));
  return row;
}

export async function newIssue(row: typeof issues.$inferInsert) {
  const [issue] = await db().insert(issues).values(row).returning();
  return issue!;
}

export async function updateIssue(workspaceId: string, id: string, patch: Partial<Pick<WatchIssue, "before" | "after" | "closedAt" | "closedAs" | "urgency" | "reminders">>) {
  await db().update(issues).set(patch).where(and(eq(issues.workspaceId, workspaceId), eq(issues.id, id)));
}

export async function addChange(row: typeof changes.$inferInsert) {
  await db().insert(changes).values(row);
}

const needsTrim = (dayStart: Date) => or(isNull(workspaces.historyTrimmedAt), lt(workspaces.historyTrimmedAt, dayStart));

export function historyDue(dayStart: Date, at: Date) {
  return db().select({ workspaceId: workspaces.id }).from(workspaces)
    .innerJoin(subscriptions, eq(subscriptions.workspaceId, workspaces.id)).where(and(needsTrim(dayStart), workingThrough(at)));
}

export async function lockedHistoryPlan(workspaceId: string, dayStart: Date) {
  const [workspace] = await db().select({ id: workspaces.id }).from(workspaces)
    .where(and(eq(workspaces.id, workspaceId), needsTrim(dayStart))).for("update");
  if (!workspace) return undefined;
  const [subscription] = await db().select({ plan: subscriptions.plan }).from(subscriptions)
    .where(and(eq(subscriptions.workspaceId, workspaceId), workingThrough(now())));
  return subscription?.plan;
}

export async function trimHistory(workspaceId: string, dayStart: Date, cutoff: Date) {
  await db().update(workspaces).set({ historyTrimmedAt: dayStart }).where(eq(workspaces.id, workspaceId));
  const readings = await db().delete(observations).where(and(eq(observations.workspaceId, workspaceId), lt(observations.lastSeen, cutoff)));
  const history = await db().delete(changes).where(and(eq(changes.workspaceId, workspaceId), lt(changes.occurredAt, cutoff)));
  const closed = await db().delete(issues).where(and(eq(issues.workspaceId, workspaceId), lt(issues.closedAt, cutoff)));
  const rankedRuns = db().select({
    id: checkIns.id, position: sql<number>`row_number() over (partition by ${checkIns.jobId} order by ${checkIns.dueAt} desc)`.as("position"),
  }).from(checkIns).where(and(eq(checkIns.workspaceId, workspaceId), isNotNull(checkIns.dueAt))).as("ranked_runs");
  const recentRuns = db().select({ id: rankedRuns.id }).from(rankedRuns).where(lte(rankedRuns.position, 14));
  const jobsHistory = await db().delete(checkIns).where(and(eq(checkIns.workspaceId, workspaceId),
    lt(checkIns.recordedAt, cutoff), notInArray(checkIns.id, recentRuns)));
  const formHistory = await db().delete(formTests).where(and(eq(formTests.workspaceId, workspaceId), lt(formTests.sentAt, cutoff)));
  return readings.count + history.count + closed.count + jobsHistory.count + formHistory.count;
}

export async function latestLinkNotice(workspaceId: string, issueId: string, kind: "opened" | "fixed" = "opened") {
  const [row] = await db().select({ at: changes.occurredAt }).from(changes)
    .where(and(eq(changes.workspaceId, workspaceId), eq(changes.issueId, issueId), eq(changes.kind, kind)))
    .orderBy(desc(changes.occurredAt)).limit(1);
  return row?.at.getTime() ?? 0;
}

export async function latestLinkIncident(workspaceId: string, monitorId: string) {
  const [row] = await db().select({ issue: issues, noticedAt: changes.occurredAt }).from(changes)
    .innerJoin(issues, and(eq(issues.id, changes.issueId), eq(issues.workspaceId, workspaceId)))
    .where(and(eq(changes.workspaceId, workspaceId), eq(changes.monitorId, monitorId), eq(changes.kind, "opened")))
    .orderBy(desc(changes.occurredAt)).limit(1);
  return row;
}

export async function workspaceTimeZone(workspaceId: string) {
  const [row] = await db().select({ timeZone: workspaces.timeZone }).from(workspaces).where(eq(workspaces.id, workspaceId));
  return row?.timeZone ?? "UTC";
}

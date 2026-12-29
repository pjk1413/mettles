import { and, asc, count, desc, eq, gt, gte, isNull, max, ne, or, sql, type SQL } from "drizzle-orm";
import { db, now } from "../providers";
import { sites } from "../sites/schema";
import { undoDuration } from "./config";
import { baselines, changes, issues, monitors, observations } from "./schema";
import type { MonitorState } from "./types";

export async function watchSite(workspaceId: string, domain: string) {
  const [site] = await db().select().from(sites).where(and(eq(sites.workspaceId, workspaceId), eq(sites.domain, domain)));
  return site;
}

const monitorSite = and(eq(monitors.siteId, sites.id), eq(monitors.workspaceId, sites.workspaceId));
const issueMonitor = and(eq(issues.monitorId, monitors.id), eq(issues.workspaceId, monitors.workspaceId));

export function openWorkspaceIssues(workspaceId: string, siteId?: string) {
  return db().select({ issue: issues, domain: sites.domain, siteId: sites.id })
    .from(issues).innerJoin(monitors, issueMonitor).innerJoin(sites, monitorSite)
    .where(and(eq(issues.workspaceId, workspaceId), isNull(issues.closedAt), siteId ? eq(sites.id, siteId) : undefined))
    .orderBy(sql`case when ${issues.urgency} = 'now' then 0 else 1 end`, desc(issues.openedAt), asc(issues.id));
}

export function siteSummaries(workspaceId: string) {
  return db().select({
    id: sites.id, domain: sites.domain, pausedAt: sites.pausedAt, lastChecked: max(monitors.lastCheckedAt),
    state: sql<MonitorState | null>`case
      when bool_or(${monitors.enabled} and ${monitors.lastState} = 'problem') then 'problem'
      when bool_or(${monitors.enabled} and ${monitors.lastState} = 'unknown') then 'unknown'
      when bool_or(${monitors.enabled} and coalesce(${monitors.lastState}, 'pending') = 'pending') then 'pending'
      when bool_or(${monitors.enabled} and ${monitors.lastState} = 'known') then 'known'
    end`,
  }).from(sites).leftJoin(monitors, monitorSite)
    .where(eq(sites.workspaceId, workspaceId)).groupBy(sites.id).orderBy(asc(sites.domain));
}

export function latestReadings(workspaceId: string, siteId: string, dkimChangedAt: Date | null) {
  return db().selectDistinctOn([observations.signal], {
    signal: observations.signal, value: observations.value, lastSeen: observations.lastSeen,
  }).from(observations)
    .innerJoin(monitors, and(eq(monitors.id, observations.monitorId), eq(monitors.workspaceId, workspaceId)))
    .where(and(
      eq(observations.workspaceId, workspaceId), eq(monitors.siteId, siteId),
      dkimChangedAt ? or(ne(observations.signal, "dkim"), gte(observations.lastSeen, dkimChangedAt)) : undefined,
    ))
    .orderBy(asc(observations.signal), desc(observations.lastSeen));
}

function changesForSite(workspaceId: string, siteId: string, condition?: SQL) {
  return db().select({
    change: changes, signal: issues.signal,
  }).from(changes)
    .innerJoin(monitors, and(eq(monitors.id, changes.monitorId), eq(monitors.workspaceId, workspaceId)))
    .leftJoin(issues, and(eq(issues.id, changes.issueId), eq(issues.workspaceId, workspaceId)))
    .leftJoin(baselines, and(
      eq(baselines.monitorId, monitors.id), eq(baselines.workspaceId, workspaceId), eq(baselines.signal, issues.signal),
    )).where(and(eq(changes.workspaceId, workspaceId), eq(monitors.siteId, siteId), condition))
    .orderBy(desc(changes.occurredAt), asc(changes.id));
}

export async function siteChanges(workspaceId: string, siteId: string) {
  const eligible = and(eq(changes.kind, "expected"), gt(changes.occurredAt, new Date(now().getTime() - undoDuration)),
    or(and(eq(changes.issueId, baselines.expectedIssueId), eq(changes.occurredAt, issues.closedAt)),
      sql`${changes.after}->'expectedLink' is not null`));
  const [recent, undo] = await Promise.all([
    changesForSite(workspaceId, siteId).limit(50),
    changesForSite(workspaceId, siteId, eligible),
  ]);
  const available = new Set(undo.map(({ change }) => change.id));
  const combined = new Map([...recent, ...undo].map(row => [row.change.id, row]));
  return [...combined.values()].sort((a, b) => b.change.occurredAt.getTime() - a.change.occurredAt.getTime())
    .map(row => ({ ...row, undoable: available.has(row.change.id) }));
}

export async function expectedLinkChange(workspaceId: string, siteId: string, id: string, at: Date) {
  const [row] = await changesForSite(workspaceId, siteId,
    and(eq(changes.id, id), eq(changes.kind, "expected"), gt(changes.occurredAt, new Date(at.getTime() - undoDuration))));
  return row?.signal === "links" && row.change.after?.type === "links" && row.change.after.expectedLink
    ? { change: row.change, expected: row.change.after.expectedLink } : null;
}

export async function finishLinkUndo(workspaceId: string, id: string) {
  await db().update(changes).set({ after: sql`${changes.after} - 'expectedLink'` })
    .where(and(eq(changes.workspaceId, workspaceId), eq(changes.id, id)));
}

export async function discardEarlierLinkUndos(workspaceId: string, monitorId: string, linkId: string) {
  await db().update(changes).set({ after: sql`${changes.after} - 'expectedLink'` })
    .where(and(eq(changes.workspaceId, workspaceId), eq(changes.monitorId, monitorId), eq(changes.kind, "expected"),
      sql`${changes.after}->'expectedLink'->>'linkId' = ${linkId}`));
}

export function siteMonitorSettings(workspaceId: string, siteId: string) {
  return db().select({ kind: monitors.kind, enabled: monitors.enabled, lastState: monitors.lastState })
    .from(monitors).where(and(eq(monitors.workspaceId, workspaceId), eq(monitors.siteId, siteId)));
}

export type SiteSummary = Awaited<ReturnType<typeof siteSummaries>>[number];
export type SiteIssue = Awaited<ReturnType<typeof openWorkspaceIssues>>[number]["issue"];

export async function issueOnSite(workspaceId: string, siteId: string, issueId: string) {
  const [match] = await db().select({ issue: issues, monitorId: monitors.id })
    .from(issues).innerJoin(monitors, issueMonitor)
    .where(and(eq(issues.workspaceId, workspaceId), eq(monitors.siteId, siteId), eq(issues.id, issueId)));
  return match;
}

export async function watchSiteCount(workspaceId: string) {
  const [row] = await db().select({ count: count() }).from(sites).where(eq(sites.workspaceId, workspaceId));
  return row?.count ?? 0;
}

export async function latestNameservers(workspaceId: string, siteId: string) {
  const [row] = await db().select({ value: observations.value }).from(observations)
    .innerJoin(monitors, and(eq(monitors.id, observations.monitorId), eq(monitors.workspaceId, workspaceId)))
    .where(and(eq(observations.workspaceId, workspaceId), eq(monitors.siteId, siteId), eq(observations.signal, "ns")))
    .orderBy(desc(observations.lastSeen)).limit(1);
  return row?.value?.type === "records" ? row.value.values : [];
}

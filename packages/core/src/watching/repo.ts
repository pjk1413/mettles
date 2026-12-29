import { and, asc, eq, isNull, lte, or } from "drizzle-orm";
import { subscriptions, workingThrough } from "../billing/schema";
import { db, now, transaction } from "../providers";
import { sites } from "../sites/schema";
import { workspaces } from "../workspaces/schema";
import { monitorKinds } from "./config";
import { monitors } from "./schema";
import type { MonitorKind, MonitorState } from "./types";

export async function addSiteMonitors(workspaceId: string, siteIds: string[], at: Date) {
  if (siteIds.length) await db().insert(monitors).values(siteIds.flatMap(siteId =>
    monitorKinds.map(kind => ({ workspaceId, siteId, kind, nextAt: at })),
  ));
}

const siteJoin = and(eq(sites.id, monitors.siteId), eq(sites.workspaceId, monitors.workspaceId));
const subscriptionJoin = eq(subscriptions.workspaceId, monitors.workspaceId);
const monitorKey = (workspaceId: string, monitorId: string) =>
  and(eq(monitors.workspaceId, workspaceId), eq(monitors.id, monitorId));

export async function claimMonitors(
  at: Date, leaseUntil: Date, limit: number, requested?: { workspaceId: string; monitorId: string },
) {
  return transaction(async () => {
    const candidates = await db().select({ monitor: monitors, domain: sites.domain, dkimSelector: sites.dkimSelector })
      .from(monitors).innerJoin(sites, siteJoin).innerJoin(subscriptions, subscriptionJoin)
      .where(and(
        requested ? monitorKey(requested.workspaceId, requested.monitorId) : lte(monitors.nextAt, at),
        or(isNull(monitors.leaseUntil), lte(monitors.leaseUntil, at)),
        isNull(sites.pausedAt), eq(monitors.enabled, true),
        workingThrough(at),
      )).orderBy(asc(monitors.nextAt), asc(monitors.id)).limit(limit)
      .for("update", { of: monitors, skipLocked: true });
    if (!candidates.length) return [];
    const { revision } = monitors;
    const work = candidates.map(({ monitor, ...site }) => ({ ...monitor, ...site, revision: monitor.revision + 1 }));
    for (const acquired of work) {
      await db().update(monitors).set({ revision: acquired.revision, leaseUntil })
        .where(and(monitorKey(acquired.workspaceId, acquired.id), eq(revision, acquired.revision - 1)));
    }
    return work;
  });
}

export type ClaimedMonitor = Awaited<ReturnType<typeof claimMonitors>>[number];

// Workspace changes take the workspace lock first. Match that order before writing rows with workspace foreign keys.
async function lockWorkspaceReference(workspaceId: string) {
  const [row] = await db().select({ id: workspaces.id }).from(workspaces)
    .where(eq(workspaces.id, workspaceId)).for("key share");
  return Boolean(row);
}

export async function lockClaim(work: ClaimedMonitor) {
  if (!await lockWorkspaceReference(work.workspaceId)) return null;
  const at = now();
  const [current] = await db().select({ id: monitors.id }).from(monitors)
    .innerJoin(sites, siteJoin).innerJoin(subscriptions, subscriptionJoin)
    .where(and(
      monitorKey(work.workspaceId, work.id), eq(monitors.revision, work.revision),
      isNull(sites.pausedAt), eq(monitors.enabled, true), workingThrough(at),
    )).for("update", { of: monitors });
  return current ? at : null;
}

export async function schedule(workspaceId: string, monitorId: string, nextAt: Date, lastCheckedAt: Date, lastState: MonitorState) {
  await db().update(monitors).set({ nextAt, lastCheckedAt, lastState, leaseUntil: null }).where(monitorKey(workspaceId, monitorId));
}

export async function lockMonitor(workspaceId: string, monitorId: string) {
  if (!await lockWorkspaceReference(workspaceId)) return false;
  const [row] = await db().select({ id: monitors.id }).from(monitors)
    .where(monitorKey(workspaceId, monitorId)).for("update");
  return Boolean(row);
}

export async function linkSummaryMonitor(workspaceId: string, siteId: string) {
  const [row] = await db().select({ id: monitors.id }).from(monitors).where(and(
    eq(monitors.workspaceId, workspaceId), eq(monitors.siteId, siteId), eq(monitors.kind, "link-summary"),
  ));
  return row?.id;
}

export async function monitorForSite(workspaceId: string, siteId: string, kind: MonitorKind) {
  const [row] = await db().select({ id: monitors.id }).from(monitors)
    .where(and(eq(monitors.workspaceId, workspaceId), eq(monitors.siteId, siteId), eq(monitors.kind, kind)));
  return row?.id;
}

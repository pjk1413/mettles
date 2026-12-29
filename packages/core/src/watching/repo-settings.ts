import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "../providers";
import { sites } from "../sites/schema";
import { baselines, issues, monitors } from "./schema";
import type { MonitorKind } from "./types";

const siteKey = (workspaceId: string, siteId: string) => and(eq(sites.workspaceId, workspaceId), eq(sites.id, siteId));
const monitorsForSite = (workspaceId: string, siteId: string) =>
  and(eq(monitors.workspaceId, workspaceId), eq(monitors.siteId, siteId));
// A running checker call owns the lease until it expires. Changing settings only fences its write.
const invalidateReading = () => ({ revision: sql`${monitors.revision} + 1`, lastState: null });

export async function saveManualCheck(workspaceId: string, siteId: string, at: Date) {
  await db().update(sites).set({ manualCheckAt: at }).where(siteKey(workspaceId, siteId));
}

export async function setSitePause(workspaceId: string, siteId: string, paused: boolean, at: Date) {
  await db().update(sites).set({ pausedAt: paused ? at : null }).where(siteKey(workspaceId, siteId));
  await db().update(monitors).set({ ...invalidateReading(), nextAt: at }).where(monitorsForSite(workspaceId, siteId));
}

export async function setSiteChecks(workspaceId: string, siteId: string, enabled: ReadonlySet<MonitorKind>, at: Date) {
  const rows = await db().select({ id: monitors.id, kind: monitors.kind, enabled: monitors.enabled })
    .from(monitors).where(and(monitorsForSite(workspaceId, siteId), inArray(monitors.kind, ["records", "certificate", "web", "links", "security"])));
  for (const row of rows) {
    const on = enabled.has(row.kind);
    if (row.enabled === on) continue;
    await db().update(monitors).set({ ...invalidateReading(), enabled: on, nextAt: at })
      .where(and(monitorsForSite(workspaceId, siteId), eq(monitors.id, row.id)));
  }
}

export async function updateSelector(workspaceId: string, siteId: string, selector: string | null, at: Date) {
  await db().update(sites).set({ dkimSelector: selector, dkimChangedAt: at }).where(siteKey(workspaceId, siteId));
  const [monitor] = await db().update(monitors).set({ ...invalidateReading(), nextAt: at })
    .where(and(monitorsForSite(workspaceId, siteId), eq(monitors.kind, "records"))).returning({ id: monitors.id });
  if (!monitor) return;
  await db().delete(baselines).where(and(
    eq(baselines.workspaceId, workspaceId), eq(baselines.monitorId, monitor.id), eq(baselines.signal, "dkim"),
  ));
  await db().update(issues).set({ closedAt: at }).where(and(
    eq(issues.workspaceId, workspaceId), eq(issues.monitorId, monitor.id), eq(issues.signal, "dkim"), isNull(issues.closedAt),
  ));
}

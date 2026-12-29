import { and, eq, isNull, lt, lte, notExists, or, sql } from "drizzle-orm";
import { db, transaction } from "../providers";
import { changes, monitors, watchRuns } from "./schema";

type MonitoredSite = { id: string; workspaceId: string };
export type WebSample = MonitoredSite & { at: Date; available: boolean | null };

export async function beginWatchRun(at: Date) {
  const [run] = await db().insert(watchRuns).values({ startedAt: at }).returning({ id: watchRuns.id });
  return run!.id;
}

async function reschedule(web: MonitoredSite[], retryAt: Date) {
  if (!web.length) return;
  const owned = web.map(site => and(eq(monitors.workspaceId, site.workspaceId), eq(monitors.id, site.id)));
  await db().update(monitors).set({ nextAt: sql`least(${monitors.nextAt}, ${retryAt.toISOString()}::timestamptz)` })
    .where(and(eq(monitors.kind, "web"), or(...owned)));
}

export async function finishWatchRun(id: string, at: Date, suspect: boolean, web: WebSample[], retryAt: Date) {
  await transaction(async () => {
    const [finished] = await db().update(watchRuns).set({ state: suspect ? "suspect" : "ready", finishedAt: at })
      .where(and(eq(watchRuns.id, id), eq(watchRuns.state, "running"))).returning({ id: watchRuns.id });
    if (!finished) return;
    if (suspect) await reschedule(web, retryAt);
    else {
      for (const sample of web) {
        if (sample.available === null) continue;
        await db().update(monitors).set({
          availabilityVerifiedAt: sql`greatest(${monitors.availabilityVerifiedAt}, ${sample.at.toISOString()}::timestamptz)`,
        }).where(and(eq(monitors.workspaceId, sample.workspaceId), eq(monitors.id, sample.id)));
      }
    }
  });
}

export async function recoverWatchRuns(at: Date, cutoff: Date) {
  await transaction(async () => {
    const abandoned = await db().update(watchRuns).set({ state: "suspect", finishedAt: at })
      .where(and(eq(watchRuns.state, "running"), lte(watchRuns.startedAt, cutoff))).returning({ id: watchRuns.id });
    for (const run of abandoned) {
      const web = await db().selectDistinct({ id: changes.monitorId, workspaceId: changes.workspaceId })
        .from(changes).where(and(eq(changes.runId, run.id), isNull(changes.alertsProcessedAt)));
      await reschedule(web, at);
    }
    await db().delete(watchRuns).where(and(
      lt(watchRuns.finishedAt, new Date(at.getTime() - 7 * 86_400_000)),
      notExists(db().select({ id: changes.id }).from(changes).where(and(eq(changes.runId, watchRuns.id), isNull(changes.alertsProcessedAt)))),
    ));
  });
}

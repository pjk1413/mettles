import { plans } from "../billing";
import { readLinks, saveLinks } from "../link-pages";
import { log, now, transaction } from "../providers";
import { day, intervals, leaseDuration, minute, signals, tickLimit } from "./config";
import { claimMonitors, lockClaim, schedule, type ClaimedMonitor } from "./repo";
import { historyDue, lockedHistoryPlan, trimHistory } from "./repo-history";
import { beginWatchRun, finishWatchRun, recoverWatchRuns, type WebSample } from "./repo-runs";
import { updateLinkSummary } from "./service-summary";
import { readMonitor } from "./service-readings";
import { recordReading } from "./service-state";
import type { MonitorState, Readings } from "./types";

const batchSize = 8;

// Hash each site into a stable minute within the check interval.
function nextRegularRun(work: ClaimedMonitor, at: Date): Date {
  const spacing = intervals[work.kind];
  const offset = (Number.parseInt(work.siteId.slice(0, 8), 16) % (spacing / minute)) * minute;
  const ms = at.getTime();
  const slot = Math.floor(ms / spacing) * spacing + offset;
  return new Date(slot > ms ? slot : slot + spacing);
}

function monitorState(work: ClaimedMonitor, readings: Readings, confirmAt: Date | null): MonitorState {
  if (confirmAt) return "pending";
  const required = signals[work.kind].filter(signal => signal !== "dkim" || work.dkimSelector);
  const values = required.map(signal => readings[signal]);
  if (values.some(value => !value)) return "unknown";
  if (values.some(value => value && (("problem" in value && value.problem) ||
    (value.type === "availability" && !value.available)))) return "problem";
  return "known";
}

async function runLinksMonitor(work: ClaimedMonitor & { runId?: string }) {
  if (!work.linkPageId) return null;
  const read = await readLinks(work.workspaceId, work.siteId, work.linkPageId, work.domain);
  if (!read) return null;
  return transaction(async () => {
    const at = await lockClaim(work);
    if (!at) return null;
    const { retryAt, state } = await saveLinks(read, at);
    await updateLinkSummary(work.workspaceId, work.siteId, at, { runId: work.runId });
    await schedule(work.workspaceId, work.id, retryAt ?? nextRegularRun(work, at), at, state);
    return { readings: {} as Readings, at };
  });
}

export async function runMonitor(work: ClaimedMonitor & { runId?: string }) {
  if (work.kind === "links") return runLinksMonitor(work);
  if (work.kind === "link-summary") return null;
  let readings: Readings = {};
  try {
    readings = await readMonitor[work.kind](work.domain, work.dkimSelector ?? undefined);
  } catch {
    // A checker failure is an unknown reading for every signal in this monitor.
  }
  return transaction(async () => {
    const at = await lockClaim(work);
    if (!at) return null;
    let confirmAt: Date | null = null;
    for (const signal of signals[work.kind]) {
      const retryAt = await recordReading(work, signal, readings[signal] ?? null, at);
      if (retryAt && (!confirmAt || retryAt < confirmAt)) confirmAt = retryAt;
    }
    await schedule(work.workspaceId, work.id, confirmAt ?? nextRegularRun(work, at), at, monitorState(work, readings, confirmAt));
    return { readings, at };
  });
}

type WatchRun = { id: string; web: Map<string, WebSample> };

export async function runWatching(startedAt = now(), run?: WatchRun): Promise<number> {
  const stopAt = startedAt.getTime() + tickLimit;
  let finished = 0;
  for (let at = now(); at.getTime() < stopAt; at = now()) {
    const batch = await claimMonitors(at, new Date(at.getTime() + leaseDuration), batchSize);
    if (!batch.length) break;
    const done = await Promise.all(batch.map(async work => {
      const result = await runMonitor({ ...work, runId: run?.id });
      if (run && work.kind === "web" && result) {
        const availability = result.readings.availability;
        const prior = run.web.get(work.siteId);
        if (!prior || prior.at <= result.at) {
          run.web.set(work.siteId, {
            id: work.id, workspaceId: work.workspaceId, at: result.at,
            available: availability?.type === "availability" ? availability.available : null,
          });
        }
      }
      return result;
    }));
    finished += done.filter(Boolean).length;
  }
  return finished;
}

export async function runWatchCycle() {
  const startedAt = now();
  await recoverWatchRuns(startedAt, new Date(startedAt.getTime() - tickLimit - leaseDuration));
  const run: WatchRun = { id: await beginWatchRun(startedAt), web: new Map() };
  const watched = await runWatching(startedAt, run);
  const web = [...run.web.values()];
  const down = web.filter(sample => sample.available === false).length;
  const suspect = down >= 2 && down * 2 > web.length;
  const at = now();
  await finishWatchRun(run.id, at, suspect, web, new Date(startedAt.getTime() + 5 * minute));
  if (suspect) log.error("watch_availability_suspect", { checked: web.length, down });
  return { watched, suspect };
}

export async function purgeWatchHistory(): Promise<number> {
  const at = now();
  const dayStart = new Date(Math.floor(at.getTime() / day) * day);
  let removed = 0;
  for (const { workspaceId } of await historyDue(dayStart, at)) {
    removed += await transaction(async () => {
      const plan = await lockedHistoryPlan(workspaceId, dayStart);
      if (!plan) return 0;
      return trimHistory(workspaceId, dayStart, new Date(at.getTime() - plans[plan].historyDays * day));
    });
  }
  return removed;
}

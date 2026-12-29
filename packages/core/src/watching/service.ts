import { plans } from "../billing";
import { now, transaction } from "../providers";
import { day, intervals, leaseDuration, minute, signals, tickLimit } from "./config";
import { claimMonitors, lockClaim, schedule, type ClaimedMonitor } from "./repo";
import { historyDue, lockedHistoryPlan, trimHistory } from "./repo-history";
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

export async function runMonitor(work: ClaimedMonitor) {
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
    return readings;
  });
}

export async function runWatching(startedAt = now()): Promise<number> {
  const stopAt = startedAt.getTime() + tickLimit;
  let finished = 0;
  for (let at = now(); at.getTime() < stopAt; at = now()) {
    const batch = await claimMonitors(at, new Date(at.getTime() + leaseDuration), batchSize);
    if (!batch.length) break;
    const done = await Promise.all(batch.map(runMonitor));
    finished += done.filter(Boolean).length;
  }
  return finished;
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

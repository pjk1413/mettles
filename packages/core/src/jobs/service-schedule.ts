import type { JobSchedule } from "./types";

export const minute = 60_000;
const hour = 60 * minute;
const day = 24 * hour;

function localClock(zone: string) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: zone, year: "numeric", month: "numeric", day: "numeric",
    hour: "numeric", minute: "numeric", hourCycle: "h23",
  });
}

// Use UTC arithmetic for the civil calendar. These values are local clock readings.
function civilTime(instant: number, clock: Intl.DateTimeFormat) {
  const parts = Object.fromEntries(clock.formatToParts(instant).map(({ type, value }) => [type, Number(value)]));
  return Date.UTC(parts.year!, parts.month! - 1, parts.day!, parts.hour!, parts.minute!);
}

function occurrences(civil: number, clock: Intl.DateTimeFormat, skipMissing: boolean) {
  const probes = [civil - day, civil, civil + day];
  const offsets = new Set(probes.map(instant => instant - civilTime(instant, clock)));
  const possible = [...offsets].map(offset => {
    const instant = civil + offset;
    return { instant, local: civilTime(instant, clock) };
  }).sort((a, b) => a.instant - b.instant);
  const exact = possible.filter(candidate => candidate.local === civil).map(candidate => candidate.instant);
  if (exact.length || skipMissing) return exact;
  const after = possible.filter(candidate => candidate.local > civil).sort((a, b) => a.local - b.local)[0];
  return after ? [after.instant] : [];
}

function civilDue(schedule: JobSchedule, local: number, direction: 1 | -1, step: number, minutes: number) {
  const date = new Date(local);
  const start = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  if (schedule.frequency === "daily") return start + step * day + minutes * minute;
  if (schedule.frequency === "weekly") {
    const days = (direction * (schedule.weekday - date.getUTCDay()) + 7) % 7;
    return start + (direction * days + step * 7) * day + minutes * minute;
  }
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth() + step;
  const endOfMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return Date.UTC(year, month, Math.min(schedule.monthDay, endOfMonth)) + minutes * minute;
}

function nearJobDue(schedule: JobSchedule, zone: string, anchor: Date, direction: 1 | -1): Date {
  const clock = localClock(zone);
  const local = civilTime(anchor.getTime(), clock);
  const [hh, mm] = schedule.time.split(":").map(Number) as [number, number];
  const beyond = (instant: number) => direction * (instant - anchor.getTime()) > 0;
  if (schedule.frequency === "hourly") {
    const start = Math.floor(local / hour) * hour;
    // The adjacent wall hours can map out of order when a clock moves back.
    const candidates = [-3, -2, -1, 0, 1, 2, 3].flatMap(offset => occurrences(start + offset * hour + mm * minute, clock, true))
      .filter(beyond);
    if (candidates.length) return new Date(direction === 1 ? Math.min(...candidates) : Math.max(...candidates));
  } else {
    for (const step of [0, direction, 2 * direction]) {
      const [first] = occurrences(civilDue(schedule, local, direction, step, hh * 60 + mm), clock, false);
      if (first !== undefined && beyond(first)) return new Date(first);
    }
  }
  throw new RangeError("The next job run could not be scheduled.");
}

export function nextJobDue(schedule: JobSchedule, zone: string, after: Date) {
  return nearJobDue(schedule, zone, after, 1);
}

export function previousJobDue(schedule: JobSchedule, zone: string, before: Date) {
  return nearJobDue(schedule, zone, before, -1);
}

export function countsForDue(schedule: JobSchedule, zone: string, checkIn: Date, due: Date) {
  if (checkIn >= due) return true;
  const halfInterval = (due.getTime() - nearJobDue(schedule, zone, due, -1).getTime()) / 2;
  return due.getTime() - checkIn.getTime() <= halfInterval;
}

export function rebaseJobDue(schedule: JobSchedule, zone: string, lastCheckIn: Date, at: Date) {
  const due = nextJobDue(schedule, zone, at);
  return countsForDue(schedule, zone, lastCheckIn, due) ? nextJobDue(schedule, zone, due) : due;
}

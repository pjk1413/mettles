import { cancelPendingJobAlerts } from "../outbox";
import { checkDigest, now, transaction } from "../providers";
import { jobForPing, recordRun, updateJob, type Job } from "./repo";
import { queueJobRecovery } from "./service-email";
import { countsForDue, minute, nextJobDue, previousJobDue } from "./service-schedule";
import { pingKey } from "./types";

function firstDue(job: Job, zone: string, at: Date) {
  const earliest = new Date(at.getTime() - job.grace * minute - 1);
  let due = nextJobDue(job.schedule, zone, earliest);
  while (due < at) {
    const next = nextJobDue(job.schedule, zone, due);
    if (next > at) break;
    due = next;
  }
  return due;
}

export function pingJob(key: string) {
  if (!pingKey.safeParse(key).success) return "missing";
  const digest = checkDigest("job-ping", key);
  return transaction(async () => {
    const target = await jobForPing(digest);
    if (!target) return "missing";
    const { job, zone } = target;
    const at = now();
    const newWindow = !job.rateSince || at.getTime() - job.rateSince.getTime() >= minute;
    if (!newWindow && job.rateCount >= 10) return "limited";

    const expected = job.scheduledZone === zone ? job.nextDueAt : null;
    const expired = expected !== null && at.getTime() > expected.getTime() + job.grace * minute;
    const upcoming = !expected || expired ? firstDue(job, zone, at) : expected;
    const matches = countsForDue(job.schedule, zone, at, upcoming);
    // A check-in can race ahead of the worker. Preserve overdue scheduled runs before moving the pointer.
    let newestMiss: Date | null = null;
    if (expired && expected) {
      let due = previousJobDue(job.schedule, zone, upcoming);
      for (let count = 0; count < 14 && due >= expected; due = previousJobDue(job.schedule, zone, due)) {
        const missedAt = new Date(due.getTime() + job.grace * minute);
        if (missedAt >= at) continue;
        newestMiss ??= due;
        await recordRun({ workspaceId: job.workspaceId, jobId: job.id, dueAt: due, missedAt, recordedAt: missedAt });
        count++;
      }
    }
    const dueAt = matches ? upcoming : job.lateDueAt ?? newestMiss;
    const missedAt = dueAt && at.getTime() > dueAt.getTime() + job.grace * minute ? new Date(dueAt.getTime() + job.grace * minute) : null;
    await recordRun({ workspaceId: job.workspaceId, jobId: job.id, dueAt, checkedAt: at, missedAt, recordedAt: at });
    const nextDueAt = matches ? nextJobDue(job.schedule, zone, upcoming) : upcoming;
    if (job.lateDueAt) {
      await cancelPendingJobAlerts(job.id, job.lateDueAt);
      await queueJobRecovery(job, job.lateDueAt, at);
    }
    await updateJob(job, { lastCheckInAt: at, nextDueAt, scheduledZone: zone, lateDueAt: null,
      rateSince: newWindow ? at : job.rateSince, rateCount: newWindow ? 1 : job.rateCount + 1 });
    return "ok";
  });
}

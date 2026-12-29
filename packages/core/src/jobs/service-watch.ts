import { alertSettingsFor } from "../alerts";
import { workspacePlan } from "../billing";
import { now } from "../providers";
import { inWorkspaceTransaction } from "../workspaces";
import { dueJobs, jobSitePaused, ownJob, recordRun, updateJob } from "./repo";
import { queueJobAlert, queueJobIntegration } from "./service-email";
import { minute, nextJobDue, rebaseJobDue } from "./service-schedule";

export async function watchJobs() {
  let opened = 0;
  for (const { id, workspaceId } of await dueJobs(now())) {
    opened += await inWorkspaceTransaction(workspaceId, async ({ timeZone }) => {
      if (await workspacePlan(workspaceId) === "check") return 0;
      const job = await ownJob(workspaceId, id, true);
      if (!job?.nextDueAt || !job.lastCheckInAt) return 0;
      const at = now();
      if (job.scheduledZone !== timeZone || (job.siteId && await jobSitePaused(workspaceId, job.siteId))) {
        await updateJob(job, { scheduledZone: timeZone, nextDueAt: rebaseJobDue(job.schedule, timeZone, job.lastCheckInAt, at) });
        return 0;
      }

      let due = job.nextDueAt;
      let missed = 0;
      while (missed < 14 && due.getTime() + job.grace * minute <= at.getTime()) {
        const missedAt = new Date(due.getTime() + job.grace * minute);
        await recordRun({ workspaceId, jobId: id, dueAt: due, missedAt, recordedAt: missedAt });
        due = nextJobDue(job.schedule, timeZone, due);
        missed++;
      }
      if (!missed) return 0;
      await updateJob(job, { nextDueAt: due, lateDueAt: job.lateDueAt ?? job.nextDueAt });
      if (job.lateDueAt) return 0;
      if (!job.alertsPausedAt) {
        const { settings, recipients } = await alertSettingsFor(workspaceId);
        if (!settings.disabled.includes("jobs")) {
          await queueJobIntegration(job, job.nextDueAt);
          for (const recipient of recipients) {
            if (recipient.confirmedAt && recipient.confirmedAt <= at) await queueJobAlert(job, job.nextDueAt, timeZone, recipient);
          }
        }
      }
      return 1;
    });
  }
  return opened;
}

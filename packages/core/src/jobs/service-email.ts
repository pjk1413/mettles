import { randomUUID } from "node:crypto";
import { alertSettingsFor, makeAlertLink, quietNow } from "../alerts";
import { queueIntegrations } from "../integrations";
import { emailWasSent, escapeEmail, noticeEmail, queueEmail } from "../outbox";
import { env } from "../providers";
import { jobSiteDomain, jobSitePaused, type Job } from "./repo";
import { minute, nextJobDue } from "./service-schedule";

const advice = [
  "Check that the server is on and its schedule is active.",
  "Look for a full disk.",
  "Run the job by hand. We’ll close this when it checks in.",
];

const jobEmailKey = (job: Job, due: Date, recipientId: string) => `alert/${recipientId}/job/${job.id}/${due.getTime()}`;
const jobHref = (job: Job) => new URL(`/app/jobs/${job.id}`, env().WEB_URL).href;

export async function queueJobIntegration(job: Job, due: Date, recovered = false, sendAfter?: Date) {
  const domain = job.siteId ? await jobSiteDomain(job.workspaceId, job.siteId) : null;
  await queueIntegrations(job.workspaceId, [{
    sourceId: `${job.id}/${due.getTime()}`, urgent: !recovered, href: jobHref(job), sendAfter,
    context: { category: "jobs", siteId: job.siteId, jobId: job.id, due: due.getTime() },
    event: {
      id: randomUUID(), event: recovered ? "issue.fixed" : "issue.opened", domain, tool: "jobs",
      title: recovered ? `${job.name} checked in again` : `${job.name} didn’t check in`,
      before: job.lastCheckInAt ? [job.lastCheckInAt.toISOString()] : [], after: recovered ? [] : [`Missed ${due.toISOString()}`],
    },
    advice: recovered ? undefined : advice[0],
  }]);
}

export async function queueJobAlert(job: Job, due: Date, zone: string, recipient: { id: string; address: string }) {
  const dateTime = new Intl.DateTimeFormat("en-US", {
    month: "long", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: zone, timeZoneName: "short",
  });
  const deadline = new Date(due.getTime() + job.grace * minute);
  const title = `${job.name} didn’t check in`;
  const intro = `It was due ${dateTime.format(due)}. We waited until ${dateTime.format(deadline)}.`;
  const last = job.lastCheckInAt ? `It last checked in ${dateTime.format(job.lastCheckInAt)}.` : "";
  const why = "If the job didn’t run, the result you expected may be missing.";
  const subject = `Urgent: ${job.name}`;
  const open = jobHref(job);
  const settings = new URL("/app/settings/alerts", env().WEB_URL).href;
  const key = jobEmailKey(job, due, recipient.id);
  const stop = await makeAlertLink(job.workspaceId, recipient.id, "stop");
  const text = ["Mettles", subject, title, intro, last, "Does it matter?", why, "What to do", ...advice,
    `Open this job: ${open}`, `Change your alert settings: ${settings}`, `Stop these alerts: ${stop}`].filter(Boolean).join("\n");
  const html = `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"></head>
  <body style="margin:0;background:#e9edfb;font:17px/1.5 'Schibsted Grotesk',system-ui,sans-serif;color:#16181d">
  <div style="padding:32px 16px">
  <main style="max-width:600px;margin:0 auto;background:#fff;border-radius:12px;overflow:hidden">
    <div style="background:#2347c5;color:#fff;padding:18px 28px;font-weight:800;font-size:22px">mettles</div>
    <div style="padding:30px 28px 34px">
      <p style="margin:0 0 8px;font-weight:700;color:#a8270c">${escapeEmail(subject)}</p>
      <h1 style="font-size:32px;line-height:1.12;margin:0 0 14px;overflow-wrap:anywhere">${escapeEmail(title)}</h1>
      <p style="margin:0 0 16px">${escapeEmail(intro)} ${escapeEmail(last)}</p>
      <h2 style="font-size:21px;margin:24px 0 6px">Does it matter?</h2><p style="margin:0 0 16px">${escapeEmail(why)}</p>
      <h2 style="font-size:21px;margin:24px 0 6px">What to do</h2>
      <ol style="margin:0;padding-left:24px">${advice.map(step => `<li style="margin-bottom:6px">${escapeEmail(step)}</li>`).join("")}</ol>
      <p style="margin:24px 0 0"><a href="${escapeEmail(open)}" style="display:inline-block;background:#ff5a36;color:#16181d;border-radius:8px;padding:12px 22px;font-weight:700;text-decoration:none">Open this job</a></p>
      <p style="margin:24px 0 0;font-size:15px;color:#4b5161">You can <a href="${escapeEmail(settings)}">change your alert settings</a> at any time.</p>
      <p><a href="${escapeEmail(stop)}">Stop these alerts</a></p>
    </div>
  </main></div></body></html>`;
  await queueEmail(key, "alert", { to: recipient.address, subject, text, html }, undefined, { workspaceId: job.workspaceId });
}

export async function queueJobRecovery(job: Job, due: Date, at: Date) {
  if (job.alertsPausedAt || (job.siteId && await jobSitePaused(job.workspaceId, job.siteId))) return;
  const { settings, recipients, plan } = await alertSettingsFor(job.workspaceId);
  if (plan === "check" || settings.disabled.includes("jobs")) return;
  const end = settings.quietEnd;
  const sendAfter = end != null && quietNow(settings, at) ? nextJobDue({
    frequency: "daily", time: `${String(Math.floor(end / 60)).padStart(2, "0")}:${String(end % 60).padStart(2, "0")}`, monthDay: 1, weekday: 0,
  }, settings.timeZone, at) : undefined;
  await queueJobIntegration(job, due, true, sendAfter);
  for (const recipient of recipients) {
    const opening = jobEmailKey(job, due, recipient.id);
    if (!recipient.confirmedAt || !await emailWasSent(opening)) continue;
    await queueEmail(`${opening}/fixed`, "alert", noticeEmail(recipient.address, jobHref(job), {
      subject: `Fixed: ${job.name}`, text: [`${job.name} checked in again.`],
      action: "Open this job", note: "A check-in tells us that the job ran.",
      stop: await makeAlertLink(job.workspaceId, recipient.id, "stop"),
    }), sendAfter, { workspaceId: job.workspaceId });
  }
}

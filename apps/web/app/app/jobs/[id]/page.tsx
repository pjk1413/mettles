import { jobDetail } from "@mettles/core/jobs";
import { env } from "@mettles/core/providers";
import { ButtonLink } from "@mettles/ui";
import { notFound } from "next/navigation";
import { billingViewer } from "../../../billing-viewer";
import { JobAlertControl, jobDate, JobIssue, JobRuns, scheduleLabel } from "../job-display";
import { PrivateAddress } from "../job-form";
import { JobFrame } from "../job-frame";

export const metadata = { title: "Job details | Mettles" };

const messages: Record<string, string> = {
  saved: "Job settings saved.",
  paused: "Alerts paused. Check-ins are still recorded.",
  resumed: "Alerts resumed.",
};

export default async function JobPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ message?: string }>;
}) {
  const { id } = await params;
  const path = `/app/jobs/${encodeURIComponent(id)}`;
  const { workspaceId } = await billingViewer(path);
  const [detail, { message }] = await Promise.all([jobDetail(workspaceId, id), searchParams]);
  if (!detail) notFound();
  const { job, runs, timeZone } = detail;
  const notice = typeof message === "string" && Object.hasOwn(messages, message) ? messages[message] : null;
  const masked = `${new URL(env().WEB_URL).host}/ping/${job.keyStart}…`;
  return <JobFrame workspaceId={workspaceId}>
    <a className="back-to-sites" href="/app/jobs">All jobs</a>
    <div className="site-heading">
      <h1>{job.name}</h1>
      <ButtonLink href={`${path}/edit`} variant="outline">Edit job</ButtonLink>
    </div>
    {notice && <p className="watch-notice" role="status">{notice}</p>}
    {job.lateDueAt ? <JobIssue job={job} timeZone={timeZone} mode="detail" /> : <section className="job-summary">
      <h2>{job.lastCheckInAt ? scheduleLabel(job.schedule) : "Waiting for the first check-in"}</h2>
      <p>{job.nextDueAt ? `Next expected ${jobDate(job.nextDueAt, timeZone)}.` : "Run the job once to test it. Alerts start after we’ve heard from it."}</p>
      <JobAlertControl job={job} />
    </section>}
    <div className="job-columns job-detail-columns">
      <JobRuns runs={runs} timeZone={timeZone} />
      <PrivateAddress jobId={id} masked={masked} />
    </div>
  </JobFrame>;
}

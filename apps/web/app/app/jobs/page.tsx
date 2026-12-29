import { workspaceJobs } from "@mettles/core/jobs";
import { ButtonLink, Panel, PlainTable } from "@mettles/ui";
import { billingViewer } from "../../billing-viewer";
import { jobDate, JobIssue, JobRunStrip, scheduleLabel } from "./job-display";
import { JobFrame } from "./job-frame";

export const metadata = { title: "Jobs | Mettles" };

export default async function Jobs({ searchParams }: { searchParams: Promise<{ message?: string }> }) {
  const { workspaceId } = await billingViewer("/app/jobs");
  const [items, { message }] = await Promise.all([workspaceJobs(workspaceId), searchParams]);
  const overdue = items.filter(({ job }) => job.lateDueAt);
  return <JobFrame workspaceId={workspaceId}>
    <div className="site-heading">
      <h1>{overdue.length === 1 ? `${overdue[0]!.job.name} didn’t check in` : "Jobs"}</h1>
      <ButtonLink href="/app/jobs/add" variant="outline">Add a job</ButtonLink>
    </div>
    {message === "deleted" && <p className="watch-notice" role="status">Job deleted.</p>}
    {overdue.map(({ job, timeZone }) => <JobIssue key={job.id} job={job} timeZone={timeZone} />)}
    {items.length > 0 && <section>
      <h2>All jobs</h2>
      <PlainTable label="All jobs" columns={["Job", "Schedule", "Last 14 runs", "Last check-in"]} rows={items.map(({ job, domain, runs, timeZone }) => [
        <span key="job"><a href={`/app/jobs/${job.id}`}>{job.name}</a>{domain && <small className="job-domain">{domain}</small>}</span>,
        scheduleLabel(job.schedule),
        <JobRunStrip key="runs" runs={runs} />,
        job.lastCheckInAt ? jobDate(job.lastCheckInAt, timeZone) : "Waiting for the first check-in",
      ])} />
    </section>}
    <Panel tone="tint" className="job-empty">
      <h2>{items.length ? "Connect a job with one line" : "No jobs yet"}</h2>
      <p>Add the check-in command to the end of your script. Save a job to get its private address.</p>
      <code>curl -fsS https://mettles.dev/ping/your-job-key</code>
    </Panel>
  </JobFrame>;
}

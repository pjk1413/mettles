import type { jobDetail, JobSchedule } from "@mettles/core/jobs";
import { Button, PlainTable } from "@mettles/ui";
import { toggleJobAlerts } from "./actions";

type Details = NonNullable<Awaited<ReturnType<typeof jobDetail>>>;
type Job = Details["job"];
type Run = Details["runs"][number];

export function jobDate(date: Date, timeZone: string, clockOnly = false) {
  return new Intl.DateTimeFormat("en-US", {
    ...(clockOnly ? {} : { month: "long", day: "numeric" }), hour: "numeric", minute: "2-digit", timeZone,
  }).format(date);
}

export function scheduleLabel(schedule: JobSchedule) {
  const [hour, minute] = schedule.time.split(":").map(Number) as [number, number];
  const time = jobDate(new Date(Date.UTC(2000, 0, 1, hour, minute)), "UTC", true);
  if (schedule.frequency === "hourly") return minute === 0 ? "Every hour" : `Every hour at :${schedule.time.slice(3)}`;
  if (schedule.frequency === "daily") return `Every day, ${time}`;
  if (schedule.frequency === "monthly") return `Day ${schedule.monthDay} of each month, ${time}`;
  const day = new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone: "UTC" })
    .format(new Date(Date.UTC(2026, 0, 4 + schedule.weekday)));
  return `Every ${day}, ${time}`;
}

function runStatus(run: Run) {
  return !run.checkedAt ? "Missed" : run.missedAt ? "Late" : !run.dueAt ? "Checked in" : "On time";
}

export function JobRunStrip({ runs }: { runs: Run[] }) {
  const results = [...runs].reverse().map(runStatus);
  const empty = 14 - results.length;
  const status = results.length ? `Last ${results.length} ${results.length === 1 ? "run" : "runs"}, oldest first. ${results.join(", ")}.`
    : "No runs recorded yet.";
  return <div className="job-strip" role="img" aria-label={status}>
    {Array.from({ length: empty }, (_, index) => <span aria-hidden="true" key={`waiting-${index}`} data-result="Waiting" />)}
    {results.map((result, index) => <span aria-hidden="true" key={index} data-result={result} />)}
  </div>;
}

function runDetails(run: Run, timeZone: string) {
  if (!run.dueAt) return "Extra check-in";
  if (!run.checkedAt) return `Due at ${jobDate(run.dueAt, timeZone, true)}`;
  const difference = Math.round((run.checkedAt.getTime() - run.dueAt.getTime()) / 60_000);
  if (difference === 0) return "At the scheduled time";
  const minutes = Math.abs(difference);
  return `${minutes} ${minutes === 1 ? "minute" : "minutes"} ${difference < 0 ? "before" : "after"} it was due`;
}

export function JobRuns({ runs, timeZone }: { runs: Run[]; timeZone: string }) {
  return <section>
    <h2>Check-ins</h2>
    {runs.length ? <PlainTable label="Check-ins" columns={["When", "Result", "Details"]} rows={runs.map(run => {
      const time = run.checkedAt ?? run.dueAt ?? run.recordedAt;
      const result = runStatus(run);
      return [
        <time key="when" dateTime={time.toISOString()}>{jobDate(time, timeZone)}</time>,
        <span key="result" className="job-result"><span className={`watch-mark ${result === "Missed" || result === "Late" ? "problem" : ""}`} aria-hidden="true">
          {result === "Missed" || result === "Late" ? "!" : "✓"}</span><span>{result}</span></span>,
        runDetails(run, timeZone),
      ];
    })} /> : <p>No check-ins yet.</p>}
  </section>;
}

export function JobAlertControl({ job }: { job: Job }) {
  return <form action={toggleJobAlerts.bind(null, job.id, !job.alertsPausedAt)}>
    <Button type="submit" variant="outline">{job.alertsPausedAt ? "Resume alerts" : "Pause alerts"}</Button>
  </form>;
}

export function JobIssue({ job, timeZone, mode = "summary" }: {
  job: Job; timeZone: string; mode?: "summary" | "detail" | "site";
}) {
  if (!job.lateDueAt) return null;
  const deadline = new Date(job.lateDueAt.getTime() + job.grace * 60_000);
  const detail = mode === "detail";
  return <article className={`watch-fix job-fix${mode === "summary" ? " job-fix-compact" : ""}`}>
    <div>
      <p className="watch-fix-urgency"><span className="watch-mark problem" aria-hidden="true">!</span>
        Expected at {jobDate(job.lateDueAt, timeZone, true)}, overdue since {jobDate(deadline, timeZone, true)}
      </p>
      <h2>{detail ? "Start with the server" : <a href={`/app/jobs/${job.id}`}>
        {mode === "site" ? `${job.name} didn’t check in` : job.name}
      </a>}</h2>
      {job.lastCheckInAt && <p>
        It last checked in {jobDate(job.lastCheckInAt, timeZone)}.{!detail && " Look at the server’s schedule and disk space first."}
      </p>}
      {detail && <ol>
        <li>Check that the server is on and its schedule is still active.</li>
        <li>Look for a full disk.</li>
        <li>Run the job by hand. We’ll close this when it checks in.</li>
      </ol>}
    </div>
    <JobAlertControl job={job} />
  </article>;
}

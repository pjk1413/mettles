import type { workspaceForms } from "@mettles/core/forms";
import type { jobSummaries } from "@mettles/core/jobs";
import type { LinkSiteStats } from "@mettles/core/link-pages";
import type { MonitorKind, Signal, SiteDetail } from "@mettles/core/watching";
import { calendarDate, dateTime, issueTitle, recordName, showReading } from "../watch-copy";
import { setExpected } from "./actions";
import { WatchButton } from "./watch-button";

const groups: ReadonlyArray<{ title: string; kind: MonitorKind; signals: Signal[] }> = [
  { title: "Mail records", kind: "records", signals: ["spf", "dmarc", "mx", "dkim"] },
  { title: "DNS", kind: "records", signals: ["ns", "a", "aaaa", "cname", "txt"] },
  { title: "Certificate", kind: "certificate", signals: ["certificate"] },
  { title: "Redirects", kind: "web", signals: ["redirects"] },
  { title: "Availability", kind: "web", signals: ["availability"] },
];

function readStatus(detail: SiteDetail, group: typeof groups[number], zone: string, at: Date) {
  const { settings, problems, readings, site } = detail;
  const monitor = settings.find(check => check.kind === group.kind);
  if (!monitor?.enabled) return { text: "Not checked", mark: "quiet", icon: "–" };
  const issue = problems.find(problem => group.signals.includes(problem.signal));
  if (issue) return { text: issueTitle(issue, at), mark: "problem", icon: "!" };
  if (monitor.lastState === "pending") return { text: "Waiting for a second check", mark: "quiet", icon: "–" };
  const groupReadings = readings.filter(item => group.signals.includes(item.signal) && (item.signal !== "dkim" || site.dkimSelector));
  if (!groupReadings.length) return { text: "Waiting for the first check", mark: "quiet", icon: "–" };
  const expected = group.signals.filter(signal => signal !== "dkim" || site.dkimSelector).length;
  if (groupReadings.length < expected || groupReadings.some(item => !item.value)) return { text: "Some results couldn’t be checked", mark: "quiet", icon: "–" };
  const primary = groupReadings[0]?.value;
  const problem = groupReadings.find(item => item.value && "problem" in item.value && item.value.problem);
  if (problem) return { text: `${recordName(problem.signal)} needs a look`, mark: "quiet", icon: "–" };
  let text = group.title === "DNS" ? "No unexpected changes" : site.dkimSelector ? "SPF, DMARC, MX and DKIM unchanged" : "SPF, DMARC and MX unchanged";
  if (primary?.type === "certificate") text = `Valid until ${calendarDate(new Date(primary.validTo), zone)}`;
  if (primary?.type === "redirect") text = `Visitors reach ${primary.protocol ? primary.protocol + "//" : ""}${primary.host}${primary.path === "/" ? "" : primary.path}`;
  if (primary?.type === "availability") {
    if (!primary.available) return { text: "The site isn’t responding normally", mark: "quiet", icon: "–" };
    text = "Responding normally";
  }
  return { text, mark: "good", icon: "✓" };
}

type Forms = Awaited<ReturnType<typeof workspaceForms>>;

function formReading({ form, proof, sitePausedAt }: Forms[number]) {
  if (form.issueAt) return { text: "Leads aren’t arriving", mark: "problem", icon: "!" };
  if (proof !== "proved") return { text: "Waiting for proof", mark: "quiet", icon: "–" };
  if (form.pausedAt || sitePausedAt) return { text: "Paused", mark: "quiet", icon: "–" };
  if (form.lastArrivedAt) return { text: "A test lead has arrived", mark: "good", icon: "✓" };
  return { text: "Waiting for the first test lead", mark: "quiet", icon: "–" };
}

export function SiteReadings({ detail, timeZone, at, links, jobs, forms }: {
  detail: SiteDetail; timeZone: string; at: Date; links: LinkSiteStats; jobs: Awaited<ReturnType<typeof jobSummaries>>;
  forms: Forms;
}) {
  const root = `/app/sites/${encodeURIComponent(detail.site.domain)}`;
  const path = root + "/links";
  const active = detail.settings.some(check => check.kind === "links" && check.enabled);
  const label = !links.pages ? "No pages yet" : !active ? "Checks are switched off" : links.failedPages
    ? `Couldn’t check ${links.failedPages} ${links.failedPages === 1 ? "page" : "pages"}` : links.problems
    ? `${links.problems} of ${links.total} need fixing` : links.pending ? "Waiting for a second check"
      : links.unknown ? `${links.working} working, ${links.unknown} couldn’t be checked`
        : links.total ? `All ${links.working} links working` : "No links found yet";
  const securityMonitor = detail.settings.find(check => check.kind === "security");
  const headers = detail.readings.find(reading => reading.signal === "security")?.value;
  const headerCount = headers?.type === "security" ? headers.headers.filter(header => header.value).length : null;
  const headerStatus = !securityMonitor?.enabled ? "Not checked" : headerCount !== null
    ? `${headerCount} of 6 in place` : securityMonitor.lastState === "unknown" ? "Couldn’t check" : "Waiting for the first check";
  const securityIssue = detail.problems.some(issue => issue.signal === "security");
  const headerIcon = securityIssue ? "problem" : headerCount === 6 ? "good" : "quiet";
  const mark = !active || links.failedPages ? "quiet" : links.problems ? "problem" : links.pending || links.unknown || !links.total ? "quiet" : "good";
  const missed = jobs.filter(({ job }) => job.lateDueAt).length;
  const jobText = !jobs.length ? "None added" : missed ? `${missed} ${missed === 1 ? "job" : "jobs"} overdue`
    : jobs.every(({ job }) => job.lastCheckInAt) ? `${jobs.length} ${jobs.length === 1 ? "job is" : "jobs are"} checking in` : "Waiting for the first check-in";
  return <section>
    <h2>Everything we check</h2>
    <ul className="watch-reads">
      {groups.map(group => {
        const status = readStatus(detail, group, timeZone, at);
        return <li key={group.title}><span className={`watch-mark ${status.mark}`} aria-hidden="true">{status.icon}</span>
          <span><strong>{group.title}</strong><br />{status.text}</span></li>;
      })}
      <li><span className={`watch-mark ${mark}`} aria-hidden="true">{mark === "good" ? "✓" : mark === "problem" ? "!" : "–"}</span>
        <span><strong>Links</strong><br /><span>{label}</span></span>
        <a href={links.pages ? path : path + "/add"}>{links.pages ? "See all links" : "Add a page"}</a>
      </li>
      <li><span className={`watch-mark ${headerIcon}`} aria-hidden="true">{headerIcon === "problem" ? "!" : headerIcon === "good" ? "✓" : "–"}</span>
        <span><strong>Security headers</strong><br /><span>{headerStatus}</span></span>
        <a href={`/app/sites/${encodeURIComponent(detail.site.domain)}/security`} aria-label="See details for security headers">See details</a>
      </li>
      <li><span className="watch-mark quiet" aria-hidden="true">–</span>
        <span><strong>Forms</strong><br />{forms.length ? `${forms.length} saved` : "No forms yet"}</span>
        <a href={root + "/forms/add"}>Test a form</a>
      </li>
      {forms.map(entry => {
        const { text, mark, icon } = formReading(entry);
        return <li key={entry.form.id}><span className={`watch-mark ${mark}`} aria-hidden="true">{icon}</span>
          <span><strong>{entry.form.name}</strong><br />{text}</span>
          <a href={`${root}/forms/${entry.form.id}`} aria-label={`See details for ${entry.form.name}`}>See details</a>
        </li>;
      })}
      <li>
        <span className={`watch-mark ${missed ? "problem" : "quiet"}`} aria-hidden="true">{missed ? "!" : "–"}</span>
        <span><strong>Jobs</strong><br /><span>{jobText}</span></span>
        {!jobs.length ? <a href={`/app/jobs/add?site=${detail.site.id}`}>Add a job</a>
          : <a href={jobs.length === 1 ? `/app/jobs/${jobs[0]!.job.id}` : "/app/jobs"}>See jobs</a>}
      </li>
    </ul>
  </section>;
}

const historyLabels = {
  opened: "changed", fixed: "fixed", expected: "marked expected", undone: "reopened",
  reminder: "expires soon", renewed: "renewed",
};

export function SiteHistory({ detail, timeZone, forms }: { detail: SiteDetail; timeZone: string; forms: Forms }) {
  const { site, readings, changes } = detail;
  const formChanges = forms.flatMap(({ form }) => form.issueAt ? [{
    id: form.id, at: form.issueAt, lastArrivedAt: form.lastArrivedAt, name: form.name,
  }] : []);
  return <section className="watch-history">
    <h2>Recent changes</h2>
    <ul>
      {formChanges.sort((first, second) => second.at.getTime() - first.at.getTime()).map(change => <li key={change.id}>
        <div><strong>{change.name} stopped delivering</strong>
          {change.lastArrivedAt && <p>Last good test {dateTime(change.lastArrivedAt, timeZone)}</p>}
        </div>
        <time dateTime={change.at.toISOString()}>{dateTime(change.at, timeZone)}</time>
      </li>)}
      {changes.map(({ change, signal, undoable }) => {
        const name = recordName(signal ?? "certificate");
        return <li key={change.id}>
          <div>
            <strong>{name}{signal && signal !== "certificate" && !["availability", "redirects", "links", "security"].includes(signal) ? " record" : ""} {historyLabels[change.kind]}</strong>
            {change.kind === "opened" && (signal === "security" ? <p>One or more protections were removed or weakened.</p>
              : <p><code>{showReading(change.before, timeZone)}</code> to <code>{showReading(change.after, timeZone)}</code></p>)}
            {change.kind === "fixed" && (signal === "security" ? <p>The checked headers recovered.</p>
              : <p>Back to <code>{showReading(change.after, timeZone)}</code></p>)}
            {change.kind === "expected" && <p>You marked it expected.</p>}
            {change.milestone && <p>{change.milestone} {change.milestone === 1 ? "day" : "days"} left</p>}
            {change.kind === "renewed" && <p>{showReading(change.after, timeZone)}</p>}
            {undoable && <form action={setExpected.bind(null, site.domain, true)}>
              {signal === "links" ? <input type="hidden" name="linkChange" value={change.id} />
                : <input type="hidden" name="issue" value={change.issueId!} />}
              <WatchButton>Undo</WatchButton></form>}
          </div>
          <time dateTime={change.occurredAt.toISOString()}>{dateTime(change.occurredAt, timeZone)}</time>
        </li>;
      })}
      {site.addedAt && <li><div><strong>Added to Mettles</strong>
        <p>{readings.length ? "The first results are the starting point." : "Waiting for the first check."}</p></div>
        <time dateTime={site.addedAt.toISOString()}>{dateTime(site.addedAt, timeZone)}</time></li>}
    </ul>
    {!formChanges.length && !changes.length && !site.addedAt && <p>No recent changes.</p>}
  </section>;
}

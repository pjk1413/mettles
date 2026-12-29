import type { jobSummaries } from "@mettles/core/jobs";
import { now } from "@mettles/core/providers";
import type { watchOverview } from "@mettles/core/watching";
import { ButtonLink, ToolDrawing } from "@mettles/ui";
import { SiteFrame } from "./sites/site-frame";
import { dateTime, foundWhen, issueTitle } from "./sites/watch-copy";
import "./sites/watching.css";

type Overview = Awaited<ReturnType<typeof watchOverview>>;

export function WatchOverview({ workspaceId, overview, jobs, timeZone }: {
  workspaceId: string; overview: Overview; jobs: Awaited<ReturnType<typeof jobSummaries>>; timeZone: string;
}) {
  const { sites, problems } = overview;
  const at = now();
  const overdue = jobs.filter(({ job }) => job.lateDueAt);
  const issueCount = problems.length + overdue.length;
  const noIssues = issueCount === 0;
  const affected = new Set([...problems.map(problem => problem.siteId), ...overdue.map(({ job }) => job.siteId)]);
  const healthy = sites.filter(site => !affected.has(site.id) && site.state === "known" && site.lastChecked && !site.pausedAt);
  const everyRecentlyChecked = healthy.length > 0 && healthy.every(site => at.getTime() - site.lastChecked!.getTime() < 3_600_000);
  const latest = sites.reduce<Date | null>((date, site) => site.lastChecked && (!date || site.lastChecked > date) ? site.lastChecked : date, null);
  const calm = !noIssues || healthy.length === sites.length;
  const checks = everyRecentlyChecked && healthy.length === sites.length
    ? `All ${sites.length} ${sites.length === 1 ? "site was" : "sites were"} checked in the last hour.`
    : latest ? `Last checked ${dateTime(latest, timeZone)}.` : "Waiting for the first check.";
  return (
    <SiteFrame workspaceId={workspaceId} used={sites.length} active="To fix">
      <div className="site-heading">
        <h1>{noIssues ? "To fix" : `${issueCount} ${issueCount === 1 ? "thing" : "things"} to fix`}</h1>
        <ButtonLink href="/app/sites/add" variant="outline">Add sites</ButtonLink>
      </div>
      {(["now", "this_week"] as const).map(urgency => {
        const rows = problems.filter(({ issue }) => issue.urgency === urgency).map(({ issue, domain }) => ({
          id: issue.id, domain, href: `/app/sites/${encodeURIComponent(domain)}#issue-${issue.id}`,
          title: issueTitle(issue, at), opened: issue.openedAt,
          tool: issue.signal === "links" ? "links" as const : (issue.signal === "certificate" || issue.signal === "security") ? "security" as const : "mail" as const,
        }));
        const lateJobs = (urgency === "now" ? overdue : []).map(({ job, domain }) => ({
          id: job.id, domain, href: `/app/jobs/${job.id}`, title: `${job.name} didn’t check in`,
          opened: new Date(job.lateDueAt!.getTime() + job.grace * 60_000), tool: "jobs" as const,
        }));
        const group = [...rows, ...lateJobs].sort((first, second) => second.opened.getTime() - first.opened.getTime() || first.id.localeCompare(second.id));
        if (!group.length) return null;
        return <section key={urgency} className="watch-group">
          <h2>{urgency === "now" ? "Do these now" : "Fix these this week"}</h2>
          <ul>{group.map(row => (
            <li key={row.id}>
              <a href={row.href} className={`watch-row ${urgency === "now" ? "urgent" : ""}`}>
                <ToolDrawing tool={row.tool} />
                <span className="watch-row-content">
                  <strong>{row.title}</strong>
                  {row.domain && <span>{row.domain}</span>}
                  <time dateTime={row.opened.toISOString()}>{foundWhen(row.opened, at, timeZone)}</time>
                </span>
                <span className="watch-row-link">See the fix</span>
              </a>
            </li>
          ))}</ul>
        </section>;
      })}
      {(noIssues || healthy.length > 0) && (
        <section className="watch-calm">
          <span className={`watch-mark ${calm ? "" : "quiet"}`} aria-hidden="true">{calm ? "✓" : "–"}</span>
          <div>
            <h2>{noIssues ? "Nothing needs you right now" : `${healthy.length} other ${healthy.length === 1 ? "site is" : "sites are"} fine`}</h2>
            <p>{noIssues ? checks : everyRecentlyChecked ? "Checked in the last hour." : checks}</p>
            {noIssues && sites.some(site => site.state === "unknown") && <p>Some results couldn’t be checked.</p>}
            {noIssues && sites.some(site => site.state === "problem") && <p>Some results need a look on their site pages.</p>}
          </div>
          <a href="/app/sites">See all sites</a>
        </section>
      )}
    </SiteFrame>
  );
}

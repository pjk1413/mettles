import { now } from "@mettles/core/providers";
import type { watchOverview } from "@mettles/core/watching";
import { ButtonLink, ToolDrawing } from "@mettles/ui";
import { SiteFrame } from "./sites/site-frame";
import { dateTime, foundWhen, issueTitle } from "./sites/watch-copy";
import "./sites/watching.css";

type Overview = Awaited<ReturnType<typeof watchOverview>>;

export function WatchOverview({ workspaceId, overview, timeZone }: { workspaceId: string; overview: Overview; timeZone: string }) {
  const { sites, problems } = overview;
  const at = now();
  const noIssues = problems.length === 0;
  const affected = new Set(problems.map(problem => problem.siteId));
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
        <h1>{noIssues ? "To fix" : `${problems.length} ${problems.length === 1 ? "thing" : "things"} to fix`}</h1>
        <ButtonLink href="/app/sites/add" variant="outline">Add sites</ButtonLink>
      </div>
      {(["now", "this_week"] as const).map(urgency => {
        const group = problems.filter(({ issue }) => issue.urgency === urgency);
        if (!group.length) return null;
        return <section key={urgency} className="watch-group">
          <h2>{urgency === "now" ? "Do these now" : "Fix these this week"}</h2>
          <ul>{group.map(({ issue, domain }) => (
            <li key={issue.id}>
              <a href={`/app/sites/${encodeURIComponent(domain)}#issue-${issue.id}`} className={`watch-row ${urgency === "now" ? "urgent" : ""}`}>
                <ToolDrawing tool={issue.signal === "links" ? "links" : (issue.signal === "certificate" || issue.signal === "security") ? "security" : "mail"} />
                <span className="watch-row-content">
                  <strong>{issueTitle(issue, at)}</strong>
                  <span>{domain}</span>
                  <time dateTime={issue.openedAt.toISOString()}>{foundWhen(issue.openedAt, at, timeZone)}</time>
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

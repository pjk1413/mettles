import { now } from "@mettles/core/providers";
import { watchOverview } from "@mettles/core/watching";
import { Button, ButtonLink, PlainTable } from "@mettles/ui";
import { billingViewer } from "../../../billing-viewer";
import { SiteFrame } from "../site-frame";
import { issueTitle } from "../watch-copy";

export const metadata = { title: "Sites | Mettles" };

function filterHref(query: string, needs: boolean) {
  const params = new URLSearchParams();
  if (query) params.set("q", query);
  if (needs) params.set("filter", "need");
  return params.size ? `/app/sites?${params}` : "/app/sites";
}

export default async function SitesPage({ searchParams }: { searchParams: Promise<{ q?: string; filter?: string }> }) {
  const { workspaceId } = await billingViewer("/app/sites");
  const { q, filter } = await searchParams;
  const query = typeof q === "string" ? q.trim().slice(0, 253) : "";
  const needs = filter === "need";
  const { sites, problems } = await watchOverview(workspaceId);
  const bySite = new Map(problems.slice().reverse().map(problem => [problem.siteId, problem.issue]));
  const urgency = (siteId: string) => bySite.get(siteId)?.urgency === "now" ? 0 : bySite.has(siteId) ? 1 : 2;
  const shown = sites.filter(site => (!needs || bySite.has(site.id)) && site.domain.includes(query.toLowerCase()))
    .sort((left, right) => urgency(left.id) - urgency(right.id));
  const at = now();
  return (
    <SiteFrame workspaceId={workspaceId} used={sites.length}>
      <div className="site-heading">
        <h1>{bySite.size} of {sites.length} sites need you</h1>
        <ButtonLink href="/app/sites/add" variant="outline">Add sites</ButtonLink>
      </div>
      <div className="site-controls">
        <form action="/app/sites">
          <div>
            {needs && <input type="hidden" name="filter" value="need" />}
            <input id="site-query" name="q" type="search" aria-label="Search sites" placeholder="Find a site" maxLength={253} defaultValue={query} />
            <Button variant="outline">Search</Button>
          </div>
        </form>
        <nav aria-label="Filter sites" className="site-filters">
          <ButtonLink href={filterHref(query, false)} variant={needs ? "outline" : "dark"} aria-current={needs ? undefined : "page"}>All ({sites.length})</ButtonLink>
          <ButtonLink href={filterHref(query, true)} variant={needs ? "dark" : "outline"} aria-current={needs ? "page" : undefined}>Need you ({bySite.size})</ButtonLink>
        </nav>
      </div>
      {shown.length ? (
        <PlainTable label="Sites" columns={["Site", "Status", "What's happening"]} rows={shown.map(site => {
          const problem = bySite.get(site.id);
          const checkState = !site.lastChecked ? "Waiting" : site.state === "known" ? "Fine" : site.state === "pending" ? "Waiting"
            : site.state === "unknown" ? "Couldn’t check" : site.state === "problem" ? "Check results" : "Off";
          const status = site.pausedAt ? "Paused" : problem?.urgency === "now" ? "Fix now" : problem ? "Fix this week" : checkState;
          const detail = site.pausedAt ? "Checks and alerts are paused" : problem ? issueTitle(problem, at)
            : checkState === "Fine" ? "Nothing needs you" : !site.lastChecked ? "Waiting for the first check"
              : checkState === "Waiting" ? "Waiting for current results" : checkState === "Off" ? "Checks are switched off"
                : checkState === "Couldn’t check" ? "Some results couldn’t be checked" : "Some results need a look";
          return [
            <a key={site.id} href={`/app/sites/${encodeURIComponent(site.domain)}`}><code>{site.domain}</code></a>,
            <span className="site-waiting" key="status"><span aria-hidden="true">{status === "Fine" ? "✓" : problem ? "!" : "–"}</span> {status}</span>,
            detail,
          ];
        })} />
      ) : <p>{needs ? "Nothing needs you right now." : query ? "No sites match your search." : "No sites yet."}</p>}
      <div className="site-actions">{sites.length > 0 && <a href="/app/sites/remove">Remove sites</a>}</div>
    </SiteFrame>
  );
}

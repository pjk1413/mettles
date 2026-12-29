import { listSites } from "@mettles/core/sites";
import { Button, ButtonLink, PlainTable } from "@mettles/ui";
import { billingViewer } from "../../billing-viewer";
import { SiteFrame } from "./site-frame";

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
  const sites = await listSites(workspaceId);
  const shown = needs ? [] : sites.filter(site => site.domain.toLowerCase().includes(query.toLowerCase()));
  return (
    <SiteFrame workspaceId={workspaceId} used={sites.length}>
      <div className="site-heading">
        <h1>0 of {sites.length} sites need you</h1>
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
          <ButtonLink href={filterHref(query, true)} variant={needs ? "dark" : "outline"} aria-current={needs ? "page" : undefined}>Need you (0)</ButtonLink>
        </nav>
      </div>
      {shown.length ? (
        <PlainTable label="Sites" columns={["Site", "Status", "What's happening"]} rows={shown.map(site => [
          <code key={site.id}>{site.domain}</code>,
          <span className="site-waiting" key="status"><span aria-hidden="true">–</span> Waiting</span>,
          "Waiting for the first check",
        ])} />
      ) : <p>{needs ? "Nothing needs you right now." : query ? "No sites match your search." : "No sites yet."}</p>}
      <div className="site-actions">{sites.length > 0 && <a href="/app/sites/remove">Remove sites</a>}</div>
    </SiteFrame>
  );
}

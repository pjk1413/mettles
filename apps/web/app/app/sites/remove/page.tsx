import { plans } from "@mettles/core/billing";
import { listSites } from "@mettles/core/sites";
import { billingViewer } from "../../../billing-viewer";
import { SiteFrame } from "../site-frame";
import { RemoveForm } from "./remove-form";

export const metadata = { title: "Remove sites | Mettles" };

export default async function RemoveSitesPage({ searchParams }: { searchParams: Promise<{ plan?: string }> }) {
  const { workspaceId } = await billingViewer("/app/sites/remove");
  const { plan } = await searchParams;
  const sites = await listSites(workspaceId);
  const soloLimit = plans.solo.limits.sites;
  const toFit = plan === "solo" ? Math.max(0, sites.length - soloLimit) : 0;
  return (
    <SiteFrame workspaceId={workspaceId} used={sites.length}>
      <a className="back-to-sites" href="/app/sites">All sites</a>
      <h1>Choose sites to remove</h1>
      {toFit > 0 && <p className="site-intro">Solo covers {soloLimit} sites. You have {sites.length}, so choose {toFit} to remove before switching.</p>}
      {sites.length ? <RemoveForm sites={sites} toFit={toFit} /> : <p>No sites to remove.</p>}
    </SiteFrame>
  );
}

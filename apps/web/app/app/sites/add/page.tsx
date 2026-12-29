import { plans, workspacePlan } from "@mettles/core/billing";
import { listSites } from "@mettles/core/sites";
import { billingViewer } from "../../../billing-viewer";
import { SiteFrame } from "../site-frame";
import { SiteBatch } from "./site-batch";

export const metadata = { title: "Add sites | Mettles" };

export default async function AddSitesPage() {
  const { workspaceId } = await billingViewer("/app/sites/add");
  const [sites, plan] = await Promise.all([listSites(workspaceId), workspacePlan(workspaceId)]);
  const used = sites.length;
  return (
    <SiteFrame workspaceId={workspaceId} used={used}>
      <h1>{used ? "Add sites" : "Add your first sites"}</h1>
      <p className="site-intro">Paste your list, one domain per line. You don&apos;t need to change any DNS settings.</p>
      <SiteBatch limit={plans[plan].limits.sites} />
    </SiteFrame>
  );
}

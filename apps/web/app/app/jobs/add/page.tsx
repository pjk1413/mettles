import { listSites } from "@mettles/core/sites";
import { billingViewer } from "../../../billing-viewer";
import { saveNewJob } from "../actions";
import { JobForm } from "../job-form";
import { JobFrame } from "../job-frame";

export const metadata = { title: "Add a job | Mettles" };

export default async function AddJob({ searchParams }: { searchParams: Promise<{ site?: string }> }) {
  const { workspaceId, workspace } = await billingViewer("/app/jobs/add");
  const [sites, query] = await Promise.all([listSites(workspaceId), searchParams]);
  const siteId = sites.find(site => site.id === query.site)?.id;
  return <JobFrame workspaceId={workspaceId}>
    <a className="back-to-sites" href="/app/jobs">All jobs</a>
    <h1>Connect a backup or script</h1>
    <p className="site-intro">Tell us when it should run. If it doesn’t check in on time, we’ll let you know.</p>
    <JobForm action={saveNewJob} sites={sites.map(({ id, domain }) => ({ id, domain }))} defaults={{ siteId }} timeZone={workspace.timeZone} />
  </JobFrame>;
}

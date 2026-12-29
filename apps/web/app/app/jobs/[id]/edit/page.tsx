import { jobDetail } from "@mettles/core/jobs";
import { listSites } from "@mettles/core/sites";
import { Button } from "@mettles/ui";
import { notFound } from "next/navigation";
import { billingViewer } from "../../../../billing-viewer";
import { deleteSavedJob, saveJob } from "../../actions";
import { JobForm } from "../../job-form";
import { JobFrame } from "../../job-frame";

export const metadata = { title: "Edit job | Mettles" };

export default async function EditJob({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const path = `/app/jobs/${encodeURIComponent(id)}`;
  const { workspaceId } = await billingViewer(`${path}/edit`);
  const [detail, sites] = await Promise.all([jobDetail(workspaceId, id), listSites(workspaceId)]);
  if (!detail) notFound();
  const { job, timeZone } = detail;
  return <JobFrame workspaceId={workspaceId}>
    <a className="back-to-sites" href={path}>{job.name}</a>
    <h1>Edit this job</h1>
    <JobForm action={saveJob.bind(null, id)} sites={sites.map(({ id, domain }) => ({ id, domain }))} defaults={job} timeZone={timeZone} edit />
    <details className="job-delete">
      <summary>Delete this job</summary>
      <form action={deleteSavedJob.bind(null, id)}>
        <p>This deletes its history. The script keeps running, but we’ll stop listening for it.</p>
        <Button type="submit" variant="dark" className="job-delete-button">Delete job</Button>
      </form>
    </details>
  </JobFrame>;
}

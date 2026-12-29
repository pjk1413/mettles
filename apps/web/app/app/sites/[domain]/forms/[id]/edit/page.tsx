import { markedMessage } from "@mettles/checks/forms";
import { formDetail } from "@mettles/core/forms";
import { listSites } from "@mettles/core/sites";
import { Button } from "@mettles/ui";
import { notFound } from "next/navigation";
import { billingViewer } from "../../../../../../billing-viewer";
import { SiteFrame } from "../../../../site-frame";
import { WatchButton } from "../../../watch-button";
import { pauseSiteForm, removeSiteForm, updateSiteForm } from "../../actions";
import { EditFormEditor } from "../../form-editor";
import "../../forms.css";

export const metadata = { title: "Edit form test | Mettles" };

export default async function EditFormPage({ params }: { params: Promise<{ domain: string; id: string }> }) {
  const { domain, id } = await params;
  const path = `/app/sites/${encodeURIComponent(domain)}/forms/${encodeURIComponent(id)}`;
  const { workspaceId } = await billingViewer(path + "/edit");
  const [detail, sites] = await Promise.all([formDetail(workspaceId, domain, id), listSites(workspaceId)]);
  if (!detail) notFound();
  const { form } = detail;
  return <SiteFrame workspaceId={workspaceId} used={sites.length}>
    <a className="back-to-sites" href={path}>{form.name}</a>
    <h1>Edit this test</h1>
    <EditFormEditor action={updateSiteForm.bind(null, domain, id)} defaults={form} testMessage={markedMessage} />
    <form action={pauseSiteForm.bind(null, domain, id, !form.pausedAt)} className="form-pause">
      <WatchButton>{form.pausedAt ? "Resume daily tests" : "Pause daily tests"}</WatchButton>
    </form>
    <details className="form-stop">
      <summary>Stop testing this form</summary>
      <form action={removeSiteForm.bind(null, domain, id)}>
        <p>This deletes the test and its history. The form on the site stays in place.</p>
        <Button type="submit" variant="dark">Stop testing</Button>
      </form>
    </details>
  </SiteFrame>;
}

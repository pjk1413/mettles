import { formSite } from "@mettles/core/forms";
import { listSites } from "@mettles/core/sites";
import { Panel } from "@mettles/ui";
import { notFound } from "next/navigation";
import { billingViewer } from "../../../../../billing-viewer";
import { SiteFrame } from "../../../site-frame";
import { addSiteForm } from "../actions";
import { AddFormEditor } from "../form-editor";
import "../forms.css";

export const metadata = { title: "Test a contact form | Mettles" };

export default async function AddFormPage({ params }: { params: Promise<{ domain: string }> }) {
  const { domain } = await params;
  const root = `/app/sites/${encodeURIComponent(domain)}`;
  const { workspaceId } = await billingViewer(`${root}/forms/add`);
  const [site, sites] = await Promise.all([formSite(workspaceId, domain), listSites(workspaceId)]);
  if (!site) notFound();
  return <SiteFrame workspaceId={workspaceId} used={sites.length}>
    <a className="back-to-sites" href={root}>{domain}</a>
    <h1>Test a contact form</h1>
    <p className="site-intro">Once a day we fill in the form with a marked test lead, then check that it arrives.</p>
    <div className="form-columns">
      <AddFormEditor action={addSiteForm.bind(null, domain)} hint={`https://${domain}/contact`} />
      <Panel className="form-guide" tone="tint">
        <h2>Good to know</h2>
        <p>Test leads can show up in the client’s inbox or CRM. Let them know first.</p>
        <p>Forms with a CAPTCHA, a payment field or a file upload need a different test.</p>
      </Panel>
    </div>
  </SiteFrame>;
}

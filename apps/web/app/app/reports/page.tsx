import { workspacePlan } from "@mettles/core/billing";
import { reportList, reportSectionNames } from "@mettles/core/reports";
import { listSites } from "@mettles/core/sites";
import { ButtonLink, Panel } from "@mettles/ui";
import { billingViewer, paymentDate } from "../../billing-viewer";
import { SiteFrame } from "../sites/site-frame";
import { WatchButton } from "../sites/[domain]/watch-button";
import { makeReport, revokeReport } from "./actions";
import { ReportActions } from "./report-actions";
import "./reports.css";

export const metadata = { title: "Client reports | Mettles" };

const notices: Record<string, string> = {
  created: "Report link created.",
  off: "Report turned off.",
  invalid: "Choose a site and at least one section.",
  plan: "Client reports are part of Agency.",
};

export default async function ReportsPage({ searchParams }: {
  searchParams: Promise<{ site?: string; message?: string }>;
}) {
  const { workspaceId, workspace } = await billingViewer("/app/reports");
  const [sites, plan, { site, message }] = await Promise.all([listSites(workspaceId), workspacePlan(workspaceId), searchParams]);
  const notice = typeof message === "string" && Object.hasOwn(notices, message) ? notices[message] : null;
  const entries = plan === "agency" ? await reportList(workspaceId) : [];
  return <SiteFrame workspaceId={workspaceId} used={sites.length} active="Reports">
    <h1>Client reports</h1>
    {notice && <p className="report-notice" role="status">{notice}</p>}
    {plan !== "agency" ? <Panel tone="tint" className="report-plan">
      <h2>Client reports are part of Agency</h2>
      <p>Agency lets you share a read-only report about one site.</p>
      <ButtonLink href="/app/settings/billing" variant="outline">See plans</ButtonLink>
    </Panel> : <div className="report-columns">
      <section aria-labelledby="shared-reports">
        <h2 id="shared-reports">Shared now</h2>
        {entries.length ? <ul className="report-entries">{entries.map(entry => <li key={entry.id}>
          <div><h3>{entry.domain}</h3><p>Created {paymentDate(entry.createdAt, workspace.timeZone)}</p></div>
          <ReportActions href={entry.href} domain={entry.domain} turnOff={revokeReport.bind(null, entry.id)} />
        </li>)}</ul> : <p>No reports shared yet.</p>}
      </section>
      <Panel className="report-create" tone="tint">
        <h2>Create a report</h2>
        {sites.length ? <form action={makeReport}>
          <label htmlFor="report-site">Site</label>
          <select id="report-site" name="site" required defaultValue={sites.find(candidate => candidate.id === site)?.id ?? sites[0]?.id}>
            {sites.map(candidate => <option key={candidate.id} value={candidate.id}>{candidate.domain}</option>)}
          </select>
          <fieldset><legend>Include</legend>
            {Object.entries(reportSectionNames).map(([key, label]) => <label key={key}>
              <input type="checkbox" name="section" value={key} defaultChecked /> {label}
            </label>)}
          </fieldset>
          <WatchButton variant="primary">Create link</WatchButton>
          <p>Anyone with the link can read the report. It covers one site.</p>
        </form> : <><p>Add a site to share a report.</p><ButtonLink href="/app/sites/add" variant="outline">Add sites</ButtonLink></>}
      </Panel>
    </div>}
  </SiteFrame>;
}

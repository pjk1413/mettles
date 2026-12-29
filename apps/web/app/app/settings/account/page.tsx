import { plans, workspacePlan, workspaceUsage } from "@mettles/core/billing";
import { listProofs } from "@mettles/core/proofs";
import { Button } from "@mettles/ui";
import { billingViewer } from "../../../billing-viewer";
import { WorkspaceFrame } from "../../../workspace-frame";
import { signOut } from "../../actions";
import { SettingsTabs } from "../tabs";
import { saveReportName } from "./name-action";
import "../../sites/watching.css";
import "./account.css";

export const metadata = { title: "Account | Mettles" };

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ name?: string }> }) {
  const viewer = await billingViewer("/app/settings/account");
  const { workspaceId, workspace } = viewer;
  const [plan, usage, proofs, { name }] = await Promise.all([workspacePlan(workspaceId), workspaceUsage(workspaceId), listProofs(workspaceId), searchParams]);
  return <WorkspaceFrame active="Settings" used={usage.sites} limit={plans[plan].limits.sites}>
    <SettingsTabs active="Account" />
    <h1>Account</h1>
    <div className="account-columns">
      <section>
        <h2>Your details</h2>
        <dl className="account-details">
          <div><dt>Email</dt><dd>{viewer.email}</dd></div>
          <div><dt>Time zone</dt><dd>{workspace.timeZone}</dd></div>
        </dl>
        <form action={saveReportName} className="account-report-name">
          <label htmlFor="report-name">Name for reports</label>
          <input id="report-name" name="name" defaultValue={workspace.name} required maxLength={100} />
          {name === "saved" && <p role="status">Name saved.</p>}
          {name === "invalid" && <p role="alert">Enter a name without an email address.</p>}
          <Button type="submit" variant="outline">Save name</Button>
        </form>
        <form action={signOut}><Button type="submit" variant="outline">Sign out</Button></form>
      </section>
      <section className="account-proofs">
        <h2>Sites you’ve proved you control</h2>
        {proofs.length ? <ul>{proofs.map(({ domain, status }) => {
          const root = `/app/sites/${encodeURIComponent(domain)}`;
          return <li key={domain}>
            <span className={`watch-mark ${status === "proved" ? "good" : "quiet"}`} aria-hidden="true">{status === "proved" ? "✓" : "–"}</span>
            <div><strong><a href={root}>{domain}</a></strong>
              {status === "proved" ? <p>Forms can be tested here</p> : <p><a href={`${root}/prove`}>
                {status === "lost" ? "Prove this site again" : "Finish proving this site"}
              </a></p>}
            </div>
          </li>;
        })}</ul> : <p>No sites proved yet.</p>}
      </section>
    </div>
  </WorkspaceFrame>;
}

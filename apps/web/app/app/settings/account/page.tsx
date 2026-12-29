import { plans, workspacePlan, workspaceUsage } from "@mettles/core/billing";
import { listProofs } from "@mettles/core/proofs";
import { Button, ButtonLink } from "@mettles/ui";
import { billingViewer } from "../../../billing-viewer";
import { WorkspaceFrame } from "../../../workspace-frame";
import { signOut } from "../../actions";
import { SettingsTabs } from "../tabs";
import { DeleteAccountForm, PasswordForm } from "./account-forms";
import { saveAccountDetails } from "./actions";
import "../../sites/watching.css";
import "./account.css";

export const metadata = { title: "Account | Mettles" };

const timeZones = ["UTC", ...Intl.supportedValuesOf("timeZone")];
const notices: Record<string, string> = {
  saved: "Account details saved.",
  "email-sent": "Check the new address for a confirmation link. Your current email works until you confirm it.",
  "email-limited": "Your other details were saved. Wait a few minutes to request another email change.",
  "details-invalid": "Enter a valid email, report name and time zone.",
  "password-saved": "Password changed.",
  "delete-email": "Enter the email address on your account to confirm deletion.",
  "delete-payment": "We couldn’t cancel your plan. Your account is still active. Try again.",
};

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ message?: string }> }) {
  const viewer = await billingViewer("/app/settings/account");
  const { workspaceId, workspace } = viewer;
  const [plan, usage, proofs, { message }] = await Promise.all([workspacePlan(workspaceId), workspaceUsage(workspaceId), listProofs(workspaceId), searchParams]);
  const notice = typeof message === "string" && Object.hasOwn(notices, message) ? notices[message] : null;
  const deleting = message === "delete-email" || message === "delete-payment";
  return <WorkspaceFrame active="Settings" used={usage.sites} limit={plans[plan].limits.sites}>
    <SettingsTabs active="Account" />
    <h1>Account</h1>
    {notice && <p className={deleting ? "watch-notice account-error" : "watch-notice"} role={deleting ? "alert" : "status"}>{notice}</p>}
    <div className="account-columns">
      <section>
        <h2>Your details</h2>
        <form id="account-details" action={saveAccountDetails} className="account-fields">
          <label htmlFor="account-email">Email</label>
          <input id="account-email" name="email" type="email" defaultValue={viewer.email} autoComplete="email" required maxLength={254} />
          <label htmlFor="report-name">Name for reports</label>
          <input id="report-name" name="name" defaultValue={workspace.name} required maxLength={100} />
          <label htmlFor="account-zone">Time zone</label>
          <select id="account-zone" name="timeZone" defaultValue={workspace.timeZone} required>
            {[...new Set([workspace.timeZone, ...timeZones])].map(zone => <option key={zone} value={zone}>{zone.replaceAll("_", " ")}</option>)}
          </select>
        </form>
        <div className="account-form-actions">
          <Button type="submit" form="account-details">Save changes</Button>
          <PasswordForm />
          <form action={signOut}><Button type="submit" variant="outline">Sign out</Button></form>
        </div>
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
      <section className="account-exit">
        <h2>Delete account</h2>
        <p>This stops watching, cancels your plan and removes your sites, forms, jobs and history. You can download your data first.</p>
        <div className="account-form-actions">
          <ButtonLink variant="outline" href="/api/account/export">Download my data</ButtonLink>
          <DeleteAccountForm open={deleting} />
        </div>
      </section>
    </div>
  </WorkspaceFrame>;
}

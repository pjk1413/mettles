import { alertSettingsFor, type AlertKind } from "@mettles/core/alerts";
import { plans, workspaceUsage } from "@mettles/core/billing";
import { Button } from "@mettles/ui";
import { billingViewer } from "../../../billing-viewer";
import { WorkspaceFrame } from "../../../workspace-frame";
import { SettingsTabs } from "../tabs";
import { addAddress, saveAlertSettings, testAlerts } from "./actions";
import "./alerts.css";

export const metadata = { title: "Alert settings | Mettles" };

const checkboxes: ReadonlyArray<{ kind: AlertKind; title: string; hint?: string }> = [
  { kind: "mail_dns", title: "Mail and DNS changes" },
  { kind: "certificate", title: "Certificates", hint: "30, 14, 7 and 1 days before they expire" },
  { kind: "availability", title: "Site down", hint: "After a second check confirms it" },
  { kind: "redirects", title: "Redirect changes" },
  { kind: "forms", title: "Forms that stop delivering" },
  { kind: "links", title: "Broken links", hint: "Sent together once a day" },
  { kind: "jobs", title: "Missed jobs" },
  { kind: "security", title: "Security header changes" },
];

const messages: Record<string, string> = {
  added: "Confirmation email queued. Alerts start once the address is confirmed.",
  saved: "This address is already on your list.",
  invalid: "Enter a valid email address.",
  limit: "You’ve reached your plan’s email recipient limit.",
  test: "Test alert queued.",
  "no-recipients": "Confirm an email address before sending a test alert.",
  hours: "Choose two different quiet-hours times, or leave both blank.",
  preferences: "Alert settings saved.",
};

function timeInput(minutes: number | null | undefined) {
  if (minutes === null || minutes === undefined) return "";
  return `${Math.floor(minutes / 60).toString().padStart(2, "0")}:${(minutes % 60).toString().padStart(2, "0")}`;
}

export default async function AlertsPage({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  const { workspaceId } = await billingViewer("/app/settings/alerts");
  const [{ settings, recipients, plan }, usage] = await Promise.all([alertSettingsFor(workspaceId), workspaceUsage(workspaceId)]);
  const { notice } = await searchParams;
  const message = typeof notice === "string" && Object.hasOwn(messages, notice) ? messages[notice] : null;
  const limit = plans[plan].limits.recipients;
  return <WorkspaceFrame active="Settings" used={usage.sites} limit={plans[plan].limits.sites}>
    <SettingsTabs active="Alerts" />
    <h1>Alert settings</h1>
    {message && <p role="status" className="alerts-notice">{message}</p>}
    <div className="alerts-columns">
      <div className="alerts-recipient-column">
        <section className="alerts-destinations">
          <h2>Where alerts go</h2>
          <h3>Email</h3>
          {recipients.length ? <ul className="alerts-addresses">
            {recipients.map(item => <li key={item.id}><span>{item.address}</span><small>{item.confirmedAt ? "Confirmed" : "Waiting for confirmation"}</small></li>)}
          </ul> : <p>No email addresses added.</p>}
          {limit > 0 && <p>{recipients.length} of {limit} email addresses used</p>}
          <form action={addAddress} className="alerts-add">
            <label htmlFor="alert-email">Email address</label>
            <input id="alert-email" name="email" type="email" maxLength={254} required />
            <Button variant="outline" type="submit">Add email address</Button>
          </form>
          <form action={testAlerts}>
            <Button variant="outline" type="submit">Send a test alert</Button>
          </form>
        </section>
        <section className="alerts-quiet">
          <h2>Quiet hours</h2>
          <p>{settings.timeZone.replaceAll("_", " ")}</p>
          <div className="alerts-hours">
            <label>From<input type="time" form="alert-preferences" name="from" defaultValue={timeInput(settings.quietStart)} /></label>
            <label>Until<input type="time" form="alert-preferences" name="until" defaultValue={timeInput(settings.quietEnd)} /></label>
          </div>
          <p>Urgent alerts still come through. Everything else waits until quiet hours end.</p>
        </section>
      </div>
      <form id="alert-preferences" action={saveAlertSettings} className="alerts-preferences">
        <fieldset>
          <legend>What to alert on</legend>
          {checkboxes.map(({ kind, title, hint }) => <label className="alerts-choice" key={kind}>
            <input type="checkbox" name="kind" value={kind} defaultChecked={!settings.disabled.includes(kind)} />
            <span><strong>{title}</strong>{hint && <small>{hint}</small>}</span>
          </label>)}
        </fieldset>
        <Button type="submit" variant="primary">Save changes</Button>
      </form>
    </div>
  </WorkspaceFrame>;
}

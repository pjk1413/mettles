import { plans, workspacePlan, workspaceUsage } from "@mettles/core/billing";
import { connectSettings, webhookVerificationExample } from "@mettles/core/integrations";
import { Button, Panel } from "@mettles/ui";
import { billingViewer } from "../../../billing-viewer";
import { WorkspaceFrame } from "../../../workspace-frame";
import { SettingsTabs } from "../tabs";
import { connectSlack, removeSlack, saveSlackChannel, sendSlackTest } from "./actions";
import { WebhookForm } from "./webhook-form";
import "./connect.css";

export const metadata = { title: "Slack and webhooks | Mettles" };
const messages: Record<string, string> = {
  connected: "Slack connected. Choose where to send alerts.",
  "channel-saved": "Slack channel saved.",
  test: "Test alert queued.",
  removed: "Slack disconnected.",
  state: "This Slack connection request expired or was already used.",
  declined: "Slack was not connected.",
  channel: "Choose a channel from the list.",
  plan: "Choose a Watch plan to connect Slack.",
  missing: "Connect Slack before choosing a channel.",
  unavailable: "Slack could not complete the request. Try again.",
};
const payload = {
  id: "b2a15151-5130-4dc5-b688-0866583f5119",
  event: "issue.opened", domain: "harborlight.example", tool: "mail", title: "Incoming mail goes to a new server",
  before: ["10 mx1.mailhost.example"], after: ["10 mail.newhost.example"],
};

function Delivery({ status }: { status: NonNullable<Awaited<ReturnType<typeof connectSettings>>["webhook"]>["delivery"] }) {
  if (!status) return null;
  return <>
    {status.sentAt && <p className="connect-help">Last delivery sent.</p>}
    {status.tried > 0 && status.pending && <p className="connect-error">The last delivery failed. We’ll try again.</p>}
    {status.unconfirmed ? <p className="connect-error">We couldn’t confirm a Slack delivery. Check the channel.</p>
      : status.expiredFailure && <p className="connect-error">A delivery failed. We stopped retrying after a day.</p>}
  </>;
}

export default async function ConnectPage({ searchParams }: { searchParams: Promise<{ message?: string }> }) {
  const { workspaceId } = await billingViewer("/app/settings/connect");
  const [settings, usage, plan, { message }] = await Promise.all([
    connectSettings(workspaceId), workspaceUsage(workspaceId), workspacePlan(workspaceId), searchParams,
  ]);
  const notice = typeof message === "string" && Object.hasOwn(messages, message) ? messages[message] : null;
  return <WorkspaceFrame active="Settings" used={usage.sites} limit={plans[plan].limits.sites}>
    <SettingsTabs active="Slack and webhooks" />
    <h1>Slack and webhooks</h1>
    {notice && <p className="connect-notice" role="status">{notice}</p>}
    {!settings.allowed ? <Panel tone="tint"><h2>Send alerts to Slack or a webhook</h2><p>Included with a Watch plan.</p></Panel> :
      <div className="connect-columns">
        <section className="connect-panel connect-slack">
          <h2>Slack</h2>
          {settings.disconnected && <Panel className="connect-disconnected">
            <h3>Slack is disconnected</h3>
            <p>Reconnect to send alerts here again. Email alerts are still working.</p>
          </Panel>}
          {settings.slack ? <>
            <p className="connect-state"><span className="connect-check" aria-hidden="true">✓</span>
              <span>Connected to the {settings.slack.teamName} workspace</span></p>
            {settings.unavailable && <p className="connect-error">We couldn’t list your Slack channels. Try again.</p>}
            <form action={saveSlackChannel} className="connect-form">
              <label htmlFor="slack-channel">Send alerts to</label>
              <select id="slack-channel" name="channel" required defaultValue={settings.slack.channelId ?? ""}>
                <option value="" disabled>Choose a channel</option>
                {settings.slack.channelId && !settings.channels.some(channel => channel.id === settings.slack?.channelId)
                  && <option value={settings.slack.channelId}>#{settings.slack.channelName}</option>}
                {settings.channels.map(channel => <option key={channel.id} value={channel.id}>#{channel.name}</option>)}
              </select>
              <Button type="submit" variant="outline" disabled={!settings.channels.length}>Save channel</Button>
            </form>
            <div className="connect-actions">
              <form action={sendSlackTest}><Button type="submit" variant="dark" disabled={!settings.slack.channelId}>Send a test</Button></form>
              <form action={removeSlack}><Button type="submit" variant="outline">Disconnect</Button></form>
            </div>
            <Delivery status={settings.slack.delivery} />
          </> : <>
            {!settings.disconnected && <p>Send alerts to a channel in your Slack workspace.</p>}
            {settings.slackAvailable ? <form action={connectSlack}><Button type="submit" variant="outline">
              {settings.disconnected ? "Reconnect Slack" : "Connect Slack"}
            </Button></form> : <p className="connect-help">Slack setup is not available yet.</p>}
          </>}
        </section>
        <section className="connect-panel connect-webhook">
          <h2>Webhook</h2>
          <p>We send each alert to this address as JSON.</p>
          <WebhookForm configured={Boolean(settings.webhook)} />
          <Delivery status={settings.webhook?.delivery} />
        </section>
        <section className="connect-panel connect-payload">
          <h2>What a webhook receives</h2>
          <pre><code>{JSON.stringify(payload, null, 2)}</code></pre>
          <p>If your address doesn’t answer, we try again for up to a day. Retries keep the same ID.</p>
          <details>
            <summary>Verify the signature</summary>
            <p>Use the exact request body, the timestamp header, and your signing secret. This example checks the signature and allows five minutes of clock difference.</p>
            <pre aria-label="Webhook verification example"><code>{webhookVerificationExample}</code></pre>
          </details>
        </section>
      </div>}
  </WorkspaceFrame>;
}

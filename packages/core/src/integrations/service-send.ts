import { z } from "zod";
import { workspacePlan } from "../billing";
import { cancelPendingIntegration, deliverOutgoingIntegration, emailWasSent, queueOutgoingIntegration } from "../outbox";
import { now, postWebhook, unseal } from "../providers";
import { SlackError, slackProvider, type SlackMessage } from "../providers/slack";
import { currentSlack, currentWebhook, integrationAllowed, markSlackGone, slackFor, webhookFor } from "./repo";
import { webhookSignature } from "./service-signature";
import { alertContext, alertEvent, type IntegrationKind } from "./types";

const packet = z.object({
  event: alertEvent, urgent: z.boolean(), href: z.url(), expectedHref: z.url().optional(), advice: z.string().optional(),
  context: alertContext.optional(),
});
type Notice = z.infer<typeof packet>;

export function integrationKey(kind: IntegrationKind, workspaceId: string, version: string, eventId: string) {
  return `integration/${kind}/${workspaceId}/${version}/${eventId}`;
}

export async function queueIntegrations(workspaceId: string, notices: Array<Notice & { sourceId: string; sendAfter?: Date }>) {
  if (!notices.length) return;
  const [slack, webhook] = await Promise.all([slackFor(workspaceId), webhookFor(workspaceId)]);
  const destinations: { kind: IntegrationKind; version: string }[] = [];
  if (slack?.token && slack.channelId) destinations.push({ kind: "slack", version: slack.version });
  if (webhook) destinations.push({ kind: "webhook", version: webhook.version });
  for (const { kind, version } of destinations) {
    for (const { sourceId, sendAfter, ...notice } of notices) {
      const opening = integrationKey(kind, workspaceId, version, sourceId);
      const fixed = notice.event.event === "issue.fixed";
      if (fixed && !await emailWasSent(opening)) {
        await cancelPendingIntegration(opening);
        continue;
      }
      await queueOutgoingIntegration(fixed ? `${opening}/fixed` : opening, kind, version, notice, sendAfter, { workspaceId });
    }
  }
}

function slackMessage({ event, urgent, href, expectedHref, advice }: Notice): SlackMessage {
  const title = `${urgent ? "Urgent: " : ""}${event.title}${event.domain ? ` · ${event.domain}` : ""}`;
  const values = [
    event.before.length ? `Before: ${event.before.join(", ")}` : "",
    event.after.length ? `Now: ${event.after.join(", ")}` : "",
  ].filter(Boolean).join("\n");
  const button = (text: string, url: string) => ({ type: "button", text: { type: "plain_text", text }, url });
  return {
    text: title,
    blocks: [
      { type: "header", text: { type: "plain_text", text: title.slice(0, 150) } },
      ...(values ? [{ type: "section", text: { type: "plain_text", text: values.slice(0, 2800) } }] : []),
      ...(advice ? [{ type: "section", text: { type: "plain_text", text: advice.slice(0, 1000) } }] : []),
      { type: "actions", elements: [button(event.tool === "test" ? "Open alert settings" : "See how to fix it", href),
        ...(expectedHref ? [button("This was expected", expectedHref)] : [])] },
    ],
  };
}

async function deliver(kind: IntegrationKind, version: string, value: unknown): Promise<"sent" | "discard" | "unconfirmed"> {
  const notice = packet.parse(value);
  const opening = notice.event.event === "issue.opened";
  if (kind === "slack") {
    const connection = await currentSlack(version);
    const slack = slackProvider();
    if (!connection?.token || !connection.channelId || !slack || await workspacePlan(connection.workspaceId) === "check") return "discard";
    if (notice.context && !await integrationAllowed(connection.workspaceId, notice.context, opening)) return "discard";
    try {
      await slack.post(unseal(`slack-token:${connection.workspaceId}`, connection.token), connection.channelId, slackMessage(notice));
    } catch (error) {
      if (error instanceof SlackError && error.unconfirmed) return "unconfirmed";
      if (!(error instanceof SlackError) || !error.disconnected) throw error;
      await markSlackGone(connection.workspaceId, version, now());
      return "discard";
    }
    return "sent";
  }
  const endpoint = await currentWebhook(version);
  if (!endpoint || await workspacePlan(endpoint.workspaceId) === "check") return "discard";
  if (notice.context && !await integrationAllowed(endpoint.workspaceId, notice.context, opening)) return "discard";
  const secret = unseal(`webhook-secret:${endpoint.workspaceId}`, endpoint.secret);
  const url = unseal(`webhook-address:${endpoint.workspaceId}`, endpoint.address);
  const timestamp = String(Math.floor(now().getTime() / 1000));
  const body = JSON.stringify(notice.event);
  const result = await postWebhook({ url, body, timestamp, signature: webhookSignature(secret, timestamp, body) });
  if (!("httpStatus" in result) || result.httpStatus < 200 || result.httpStatus >= 300) {
    throw new Error("The webhook delivery failed.");
  }
  return "sent";
}

export async function sendIntegrations() {
  const attempts = await Promise.all(Array.from({ length: 4 }, async () => {
    if (!await deliverOutgoingIntegration(deliver)) return 0;
    return await deliverOutgoingIntegration(deliver) ? 2 : 1;
  }));
  return attempts.reduce<number>((total, count) => total + count, 0);
}

export function sendIntegrationTest(key: string) {
  return deliverOutgoingIntegration(deliver, key);
}

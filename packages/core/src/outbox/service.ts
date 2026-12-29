import { mailProvider, now, seal, transaction, unseal, type Email } from "../providers";
import { canSendWatchAlert, claimMessage, fenceMessageOwner, finishMessage, insertMessage, stopOldMessages, type MessageOwner } from "./repo";
import type { IntegrationMessageKind, MessageKind } from "./types";

function retryWait(tries: number) {
  return Math.min(4 * 3_600_000, 60_000 * 2 ** (tries - 1));
}

export async function queueEmail(key: string, kind: MessageKind, email: Email, sendAfter?: Date, owner?: MessageOwner): Promise<void> {
  await insertMessage(key, kind, email.to, seal(`email:${key}`, JSON.stringify(email)), now(), sendAfter, owner);
}

export async function deliverEmail(key?: string, holdAlerts = false): Promise<boolean> {
  const message = await claimMessage(now(), key, holdAlerts);
  if (!message?.payload) return false;
  const payload = message.payload;
  try {
    await transaction(async () => {
      if (!await fenceMessageOwner(message)) return;
      if (message.kind === "alert" && message.workspaceId && !await canSendWatchAlert(message.workspaceId, now())) {
        await finishMessage(message.key, message.tries, { payload: null });
        return;
      }
      const email = JSON.parse(unseal(`email:${message.key}`, payload)) as Email;
      await mailProvider().send(message.key, email);
      await finishMessage(message.key, message.tries, { sentAt: now() });
    });
  } catch {
    await finishMessage(message.key, message.tries, { nextAt: new Date(now().getTime() + retryWait(message.tries)) });
    return true;
  }
  return true;
}

export async function retryMessages(holdAlerts = false): Promise<number> {
  await stopOldMessages(now());
  let attempts = 0;
  while (attempts < 20 && await deliverEmail(undefined, holdAlerts)) attempts++;
  return attempts;
}

export { cancelPendingAlerts as cancelAlertEmails } from "./repo";

export async function queueOutgoingIntegration(key: string, kind: IntegrationMessageKind, version: string, event: unknown, sendAfter?: Date, owner?: MessageOwner) {
  await insertMessage(key, kind, version, seal(`integration:${key}`, JSON.stringify(event)), sendAfter ?? now(), undefined, owner);
}

export async function deliverOutgoingIntegration(
  send: (kind: IntegrationMessageKind, version: string, event: unknown) => Promise<"sent" | "discard" | "unconfirmed">, key?: string,
) {
  const message = await claimMessage(now(), key, false, true);
  if (!message?.payload) return false;
  const payload = message.payload;
  let slackMayBeDelivered = false;
  try {
    await transaction(async () => {
      if (!await fenceMessageOwner(message)) return;
      const outcome = await send(message.kind as IntegrationMessageKind, message.destination, JSON.parse(unseal(`integration:${message.key}`, payload)));
      slackMayBeDelivered = message.kind === "slack" && outcome !== "discard";
      await finishMessage(message.key, message.tries, outcome === "sent" ? { sentAt: now() }
        : { payload: null, ...(outcome === "unconfirmed" ? { expiredAt: now() } : {}) });
    });
  } catch {
    if (!slackMayBeDelivered) {
      await finishMessage(message.key, message.tries, { nextAt: new Date(now().getTime() + retryWait(message.tries)) });
    }
  }
  return true;
}

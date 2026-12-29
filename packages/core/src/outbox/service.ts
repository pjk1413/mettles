import { mailProvider, now, seal, unseal, type Email } from "../providers";
import { claimMessage, finishMessage, insertMessage, stopOldMessages } from "./repo";
import type { MessageKind } from "./types";

export async function queueEmail(key: string, kind: MessageKind, email: Email, sendAfter?: Date): Promise<void> {
  await insertMessage(key, kind, email.to, seal(`email:${key}`, JSON.stringify(email)), now(), sendAfter);
}

export async function deliverEmail(key?: string, holdAlerts = false): Promise<boolean> {
  const message = await claimMessage(now(), key, holdAlerts);
  if (!message?.payload) return false;
  try {
    const email = JSON.parse(unseal(`email:${message.key}`, message.payload)) as Email;
    await mailProvider().send(message.key, email);
  } catch {
    const wait = Math.min(4 * 3_600_000, 60_000 * 2 ** (message.tries - 1));
    await finishMessage(message.key, message.tries, { nextAt: new Date(now().getTime() + wait) });
    return true;
  }
  await finishMessage(message.key, message.tries, { sentAt: now() });
  return true;
}

export async function retryMessages(holdAlerts = false): Promise<number> {
  await stopOldMessages(now());
  let attempts = 0;
  while (attempts < 20 && await deliverEmail(undefined, holdAlerts)) attempts++;
  return attempts;
}

export { cancelPendingAlerts as cancelAlertEmails } from "./repo";

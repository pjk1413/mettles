import { randomBytes } from "node:crypto";
import { cancelAlertEmails } from "../outbox";
import { checkDigest, env, now } from "../providers";
import { confirmExpected } from "../watching";
import { inWorkspaceTransaction } from "../workspaces";
import { activeAlertLink, confirmRecipient, removeRecipient, saveAlertLink, useAlertLink } from "./repo";
import { alertKeyInput, type AlertLinkPurpose } from "./types";

export async function makeAlertLink(workspaceId: string, recipientId: string, purpose: AlertLinkPurpose, issueId?: string) {
  const key = randomBytes(32).toString("base64url");
  const day = 86_400_000;
  const expiresAt = purpose === "stop" ? null : new Date(now().getTime() + day * (purpose === "confirm" ? 2 : 30));
  await saveAlertLink({ hash: checkDigest("alert-link", key), workspaceId, recipientId, purpose, issueId, expiresAt });
  return new URL(`/alert/${key}`, env().WEB_URL).href;
}

export async function alertLinkPurpose(raw: string) {
  if (!alertKeyInput.safeParse(raw).success) return null;
  const current = await activeAlertLink(checkDigest("alert-link", raw), now());
  return current?.link.purpose ?? null;
}

export async function followAlertLink(raw: string) {
  if (!alertKeyInput.safeParse(raw).success) return null;
  const hash = checkDigest("alert-link", raw);
  const found = await activeAlertLink(hash, now());
  if (!found) return null;
  return inWorkspaceTransaction(found.link.workspaceId, async () => {
    const at = now();
    const current = await activeAlertLink(hash, at);
    if (!current) return null;
    const { workspaceId, purpose, recipientId, issueId } = current.link;
    if (purpose === "stop") {
      await removeRecipient(workspaceId, recipientId);
      await cancelAlertEmails(recipientId);
      return purpose;
    }
    const changed = purpose === "confirm" ? await confirmRecipient(workspaceId, recipientId, at)
      : issueId && current.recipient.confirmedAt && await confirmExpected(workspaceId, issueId);
    await useAlertLink(workspaceId, hash, at);
    return changed ? purpose : null;
  });
}

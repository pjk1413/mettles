import { randomBytes } from "node:crypto";
import { FreeCheckLimit, reserveAccountAttempt } from "../limits";
import { accountEmail, deliverEmail, queueEmail } from "../outbox";
import { authProvider, checkDigest, env, now, seal, transaction, unseal, type AuthLinkInput } from "../providers";
import { ensureWorkspace } from "../workspaces";
import { activeLink, addEmailLink, confirmUser, consumeLinks, createUser, lockAccount, purgeAccountData, revokeSessions, userByEmail } from "./repo";
import { authDeletionPending } from "./repo-deletion";
import { newSession } from "./service-session";
import { privateResponse } from "./service-timing";
import { privateKey, type AuthLinkPurpose, type LinkPurpose } from "./types";

const hour = 3_600_000;
const shopOpen = () => env().PAID_SIGNUP === "1";

export async function requestAccountLink(input: AuthLinkInput, visitor: string, schedule?: (work: () => Promise<void>) => void): Promise<void> {
  await privateResponse(async () => {
    if (input.kind !== "reset" && !shopOpen()) return;
    try {
      await reserveAccountAttempt(input.kind === "reset" ? "reset" : "signup", visitor, input.email);
    } catch (error) {
      if (error instanceof FreeCheckLimit) return;
      throw error;
    }

    if (schedule) schedule(() => issueLink(input));
    else await issueLink(input);
  });
}

async function issueLink(input: AuthLinkInput): Promise<void> {
  const deliveryKey = await transaction(async () => {
    await lockAccount(input.email);
    const current = await userByEmail(input.email);
    if (input.kind === "signup" ? current?.confirmedAt
      : !current || Boolean(current.confirmedAt) !== (input.kind === "reset")) return null;
    const provider = authProvider();
    const generated = await provider.generateLink(input);
    if (!generated || generated.identity.email !== input.email || (current && current.authId !== generated.identity.id) ||
      await authDeletionPending(generated.identity.id)) return null;
    const user = current ?? await createUser(generated.identity.id, input.email, null);
    const purpose = input.kind === "reset" ? "reset" : "confirm";
    const key = randomBytes(32).toString("base64url");
    const digest = checkDigest("account-link", key);
    const at = now();
    await consumeLinks(user.id, purpose, at);
    await addEmailLink(digest, user.id, purpose, seal(`account-link:${digest}`, generated.token), new Date(at.getTime() + hour));
    const url = new URL(purpose === "confirm" ? "/verify" : "/reset", env().WEB_URL);
    url.searchParams.set("key", key);
    const kind = purpose === "confirm" ? "confirm-email" : "reset-password";
    const messageKey = `${kind}/${digest}`;
    await queueEmail(messageKey, kind, accountEmail(input.email, purpose, url.href), undefined, { userId: user.id });
    return messageKey;
  });
  if (deliveryKey) await deliverEmail(deliveryKey);
}

export async function accountLinkIsActive(raw: unknown, purpose: LinkPurpose): Promise<boolean> {
  const key = privateKey.safeParse(raw);
  return key.success && Boolean(await activeLink(checkDigest("account-link", key.data), purpose, now()));
}

type LinkResult = { state: "expired" | "confirmed" } | { state: "reset"; session: string };

export async function useAccountLink(raw: string, purpose: AuthLinkPurpose, visitor: string, password?: string): Promise<LinkResult> {
  const expired = { state: "expired" } as const;
  const key = privateKey.safeParse(raw);
  if (!key.success) return expired;
  await reserveAccountAttempt("verify", visitor);
  const digest = checkDigest("account-link", key.data);
  const found = await activeLink(digest, purpose, now());
  if (!found) return expired;
  return transaction(async () => {
    await lockAccount(found.user.email);
    const current = await activeLink(digest, purpose, now());
    if (!current?.link.providerToken || (purpose === "reset" && password === undefined)) return expired;
    const provider = authProvider();
    const verified = await provider.verifyOtp(unseal(`account-link:${digest}`, current.link.providerToken), purpose);
    await consumeLinks(current.user.id, purpose, now());
    if (verified?.id !== current.user.authId || verified.email !== current.user.email) return expired;
    if (purpose === "confirm") {
      await confirmUser(current.user.id, now());
      await ensureWorkspace(current.user.id);
      return { state: "confirmed" };
    }
    await revokeSessions(current.user.id);
    await consumeLinks(current.user.id, "email-change", now());
    try {
      await provider.changePassword(current.user.authId, password!);
    } catch {
      // The provider may have accepted the password before its response was lost.
      // Commit the spent link and revoked sessions in either case.
      return expired;
    }
    return { state: "reset", session: await newSession(current.user.id) };
  });
}

export function purgeAccounts(): Promise<number> {
  return purgeAccountData(now());
}

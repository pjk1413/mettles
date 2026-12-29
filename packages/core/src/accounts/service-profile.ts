import { randomBytes } from "node:crypto";
import { z } from "zod";
import { FreeCheckLimit, reserveAccountAttempt } from "../limits";
import { deliverEmail, noticeEmail, queueEmail } from "../outbox";
import { authProvider, checkDigest, env, now, seal, transaction, unseal } from "../providers";
import { activeLink, addEmailLink, consumeLinks, lockAccount, revokeSessions, updateAccountEmail, userByEmail, userById } from "./repo";
import { newSession } from "./service-session";
import { emailAddress, passwordInput, privateKey } from "./types";

const hour = 3_600_000;
const purpose = "email-change";
const passwordChange = z.object({ current: z.string().min(1).max(1024), password: passwordInput, again: z.string().max(1024) })
  .refine(input => input.password === input.again, { path: ["again"] });

async function lockAddresses(first: string, second: string) {
  for (const email of [...new Set([first, second])].sort()) await lockAccount(email);
}

export async function requestEmailChange(userId: string, input: unknown, visitor: string) {
  const requested = emailAddress.safeParse(input);
  const account = await userById(userId);
  if (!requested.success || !account?.confirmedAt) return "invalid";
  const email = requested.data;
  if (email === account.email) return "same";
  try {
    await reserveAccountAttempt("reset", visitor, email);
  } catch (error) {
    if (error instanceof FreeCheckLimit) return "limited";
    throw error;
  }

  const delivery = await transaction(async () => {
    await lockAddresses(account.email, email);
    if ((await userById(userId))?.email !== account.email || await userByEmail(email)) return null;
    const key = randomBytes(32).toString("base64url");
    const digest = checkDigest("account-link", key);
    const at = now();
    await consumeLinks(userId, purpose, at);
    await addEmailLink(digest, userId, purpose, seal(`email-change:${digest}`, email), new Date(at.getTime() + hour));
    const href = new URL("/confirm-email", env().WEB_URL);
    href.searchParams.set("key", key);
    const message = `email-change/${digest}`;
    await queueEmail(message, "email-change", noticeEmail(email, href.href, {
      subject: "Confirm your new Mettles email",
      text: ["Confirm this email address to use it when you sign in to Mettles."],
      action: "Confirm new email",
      note: "This link works for one hour.",
    }), undefined, { userId });
    return message;
  });
  if (delivery) await deliverEmail(delivery);
  return "sent";
}

export async function confirmEmailChange(input: unknown, visitor: string) {
  const key = privateKey.safeParse(input);
  if (!key.success) return "expired";
  await reserveAccountAttempt("verify", visitor);
  const digest = checkDigest("account-link", key.data);
  const found = await activeLink(digest, purpose, now());
  if (!found?.link.providerToken) return "expired";
  const email = unseal(`email-change:${digest}`, found.link.providerToken);

  const result = await transaction(async () => {
    await lockAddresses(found.user.email, email);
    const current = await activeLink(digest, purpose, now());
    if (current?.user.email !== found.user.email || await userByEmail(email)) return null;
    if (!await authProvider().changeEmail(current.user.authId, email)) return null;
    await updateAccountEmail(current.user.id, email);
    await revokeSessions(current.user.id);
    const at = now();
    await consumeLinks(current.user.id, purpose, at);
    await consumeLinks(current.user.id, "reset", at);
    await consumeLinks(current.user.id, "confirm", at);
    const message = `email-changed/${digest}`;
    await queueEmail(message, "email-changed", noticeEmail(current.user.email, new URL("/support", env().WEB_URL).href, {
      subject: "Your Mettles sign-in email changed",
      text: ["Your account now uses the email address you confirmed."],
      action: "Contact support",
      note: "If you didn’t change your address, contact Mettles support.",
    }), undefined, { userId: current.user.id });
    return message;
  });
  if (!result) return "expired";
  await deliverEmail(result);
  return "changed";
}

export async function changeAccountPassword(userId: string, input: unknown, visitor: string) {
  const parsed = passwordChange.safeParse(input);
  if (!parsed.success) return { state: "invalid" as const, message: parsed.error.issues[0]?.message ?? "Check the new password." };
  const account = await userById(userId);
  if (!account?.confirmedAt) return { state: "missing" as const };
  await reserveAccountAttempt("signin", visitor, account.email);
  return transaction(async () => {
    await lockAccount(account.email);
    if ((await userById(userId))?.email !== account.email) return { state: "missing" as const };
    const provider = authProvider();
    const verified = await provider.signIn(account.email, parsed.data.current);
    if (verified?.id !== account.authId) return { state: "invalid" as const, message: "The current password didn’t match." };
    await revokeSessions(userId);
    await consumeLinks(userId, "reset", now());
    await consumeLinks(userId, purpose, now());
    try {
      await provider.changePassword(account.authId, parsed.data.password);
    } catch {
      return { state: "failed" as const };
    }
    return { state: "saved" as const, session: await newSession(userId) };
  });
}

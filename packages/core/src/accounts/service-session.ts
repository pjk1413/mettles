import { randomBytes } from "node:crypto";
import { reserveAccountAttempt } from "../limits";
import { authProvider, checkDigest, now, transaction } from "../providers";
import { ensureWorkspace } from "../workspaces";
import { addSession, confirmUser, createUser, lockAccount, removeSession, userByEmail, userBySession } from "./repo";
import { authDeletionPending } from "./repo-deletion";
import { privateKey, type signInInput } from "./types";
import { privateResponse } from "./service-timing";
import type { z } from "zod";

export const sessionSeconds = 30 * 86_400;

export async function newSession(userId: string): Promise<string> {
  await ensureWorkspace(userId);
  const token = randomBytes(32).toString("base64url");
  await addSession(checkDigest("account-session", token), userId, new Date(now().getTime() + sessionSeconds * 1000));
  return token;
}

export function sessionUser(raw: unknown) {
  const token = privateKey.safeParse(raw);
  return token.success ? userBySession(checkDigest("account-session", token.data), now()) : Promise.resolve(undefined);
}

export async function endSession(raw: unknown): Promise<void> {
  const token = privateKey.safeParse(raw);
  if (token.success) await removeSession(checkDigest("account-session", token.data));
}

export function signIn(input: z.infer<typeof signInInput>, visitor: string): Promise<string | null> {
  return privateResponse(async () => {
    await reserveAccountAttempt("signin", visitor, input.email);
    return transaction(async () => {
      await lockAccount(input.email);
      const provider = authProvider();
      const signed = await provider.signIn(input.email, input.password);
      if (!signed || signed.email !== input.email || await authDeletionPending(signed.id)) return null;
      const stored = await userByEmail(input.email);
      if (stored && stored.authId !== signed.id) return null;
      if (!stored) {
        // A provider response can arrive after the retry worker deletes that identity.
        const current = await provider.signIn(input.email, input.password);
        if (current?.id !== signed.id || current.email !== input.email) return null;
      }
      const user = stored ?? await createUser(signed.id, signed.email, now());
      if (!user.confirmedAt) await confirmUser(user.id, now());
      return newSession(user.id);
    });
  });
}

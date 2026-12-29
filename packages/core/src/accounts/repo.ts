import { and, eq, gt, isNull, lte, or, sql } from "drizzle-orm";
import { db } from "../providers";
import { emailLinks, sessions, users } from "./schema";
import type { LinkPurpose } from "./types";

export async function lockAccount(email: string): Promise<void> {
  await db().execute(sql`select pg_advisory_xact_lock(hashtextextended(${email}, 0))`);
}

export async function userByEmail(email: string) {
  const [user] = await db().select().from(users).where(eq(users.email, email)).limit(1);
  return user;
}

export async function userById(id: string) {
  const [user] = await db().select().from(users).where(eq(users.id, id));
  return user;
}

export async function updateAccountEmail(id: string, email: string) {
  await db().update(users).set({ email }).where(eq(users.id, id));
}

export async function removeAccount(id: string) {
  await db().delete(users).where(eq(users.id, id));
}

export async function createUser(authId: string, email: string, confirmedAt: Date | null) {
  const [user] = await db().insert(users).values({ authId, email, confirmedAt }).returning();
  return user!;
}

export async function confirmUser(id: string, at: Date): Promise<void> {
  await db().update(users).set({ confirmedAt: at }).where(and(eq(users.id, id), isNull(users.confirmedAt)));
}

export async function addSession(keyHash: string, userId: string, expiresAt: Date): Promise<void> {
  await db().insert(sessions).values({ keyHash, userId, expiresAt });
}

export async function userBySession(keyHash: string, at: Date) {
  const [row] = await db().select({ id: users.id, email: users.email }).from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id)).where(and(eq(sessions.keyHash, keyHash), gt(sessions.expiresAt, at)));
  return row;
}

export async function removeSession(keyHash: string): Promise<void> {
  await db().delete(sessions).where(eq(sessions.keyHash, keyHash));
}

export async function revokeSessions(userId: string): Promise<void> {
  await db().delete(sessions).where(eq(sessions.userId, userId));
}

export async function addEmailLink(keyHash: string, userId: string, purpose: LinkPurpose, providerToken: string, expiresAt: Date): Promise<void> {
  await db().insert(emailLinks).values({ keyHash, userId, purpose, providerToken, expiresAt });
}

export async function activeLink(keyHash: string, purpose: LinkPurpose, at: Date) {
  const [result] = await db().select({ link: emailLinks, user: users }).from(emailLinks)
    .innerJoin(users, eq(emailLinks.userId, users.id)).where(and(
      eq(emailLinks.keyHash, keyHash), eq(emailLinks.purpose, purpose), isNull(emailLinks.usedAt), gt(emailLinks.expiresAt, at),
    ));
  return result;
}

export async function consumeLinks(userId: string, purpose: LinkPurpose, at: Date): Promise<void> {
  await db().update(emailLinks).set({ usedAt: at, providerToken: null }).where(and(
    eq(emailLinks.userId, userId), eq(emailLinks.purpose, purpose), isNull(emailLinks.usedAt),
  ));
}

export async function purgeAccountData(at: Date): Promise<number> {
  const oldSessions = await db().delete(sessions).where(lte(sessions.expiresAt, at)).returning({ keyHash: sessions.keyHash });
  const oldLinks = await db().delete(emailLinks)
    .where(or(lte(emailLinks.expiresAt, at), lte(emailLinks.usedAt, at))).returning({ keyHash: emailLinks.keyHash });
  return oldSessions.length + oldLinks.length;
}

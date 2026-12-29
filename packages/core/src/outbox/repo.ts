import { and, asc, desc, eq, gt, inArray, isNotNull, isNull, like, lte, ne, notInArray, or, sql } from "drizzle-orm";
import { users } from "../accounts/schema";
import { subscriptions, workingThrough } from "../billing/schema";
import { db, transaction } from "../providers";
import { workspaces } from "../workspaces/schema";
import { messages } from "./schema";
import { integrationKinds, type IntegrationMessageKind, type MessageKind } from "./types";

const day = 86_400_000;

export type MessageOwner = { workspaceId?: string | null; userId?: string | null };

export async function insertMessage(key: string, kind: MessageKind, destination: string, payload: string, at: Date, nextAt = at, owner: MessageOwner = {}): Promise<void> {
  await db().insert(messages).values({ key, kind, destination, payload, nextAt, createdAt: at, ...owner }).onConflictDoNothing();
}

export async function fenceMessageOwner({ workspaceId, userId }: MessageOwner) {
  if (workspaceId) {
    const [workspace] = await db().select({ id: workspaces.id }).from(workspaces).where(eq(workspaces.id, workspaceId)).for("key share");
    if (!workspace) return false;
  }
  if (userId) {
    const [user] = await db().select({ id: users.id }).from(users).where(eq(users.id, userId)).for("key share");
    if (!user) return false;
  }
  return true;
}

export async function canSendWatchAlert(workspaceId: string, at: Date) {
  const [subscription] = await db().select({ workspaceId: subscriptions.workspaceId }).from(subscriptions)
    .where(and(eq(subscriptions.workspaceId, workspaceId), workingThrough(at)));
  return Boolean(subscription);
}

export function claimMessage(at: Date, key?: string, holdAlerts = false, integrations = false) {
  return transaction(async () => {
    const [candidate] = await db().select({ key: messages.key }).from(messages).where(and(
      key === undefined ? undefined : eq(messages.key, key),
      integrations ? inArray(messages.kind, integrationKinds) : notInArray(messages.kind, [...integrationKinds]),
      holdAlerts ? ne(messages.kind, "alert") : undefined,
      isNotNull(messages.payload), isNull(messages.sentAt), lte(messages.nextAt, at),
      gt(messages.createdAt, new Date(at.getTime() - day)),
      or(isNull(messages.leaseUntil), and(ne(messages.kind, "slack"), lte(messages.leaseUntil, at))),
    )).orderBy(asc(messages.nextAt)).limit(1).for("update", { skipLocked: true });
    if (!candidate) return undefined;
    const rows = await db().update(messages).set({
      leaseUntil: new Date(at.getTime() + 60_000), tries: sql`${messages.tries} + 1`,
    }).where(eq(messages.key, candidate.key)).returning();
    return rows[0];
  });
}

export async function finishMessage(key: string, attempt: number, result: { sentAt: Date } | { nextAt: Date } | { payload: null; expiredAt?: Date }): Promise<void> {
  const state = "sentAt" in result ? { ...result, payload: null } : result;
  await db().update(messages).set({ ...state, leaseUntil: null })
    .where(and(eq(messages.key, key), eq(messages.tries, attempt), isNull(messages.sentAt)));
}

export async function latestIntegrationDelivery(kind: IntegrationMessageKind, destination: string) {
  const scope = and(eq(messages.kind, kind), eq(messages.destination, destination));
  const [[row], [failure]] = await Promise.all([
    db().select({
      tried: messages.tries, pending: sql<boolean>`${messages.payload} IS NOT NULL`, sentAt: messages.sentAt,
      nextAt: messages.nextAt, expiredAt: messages.expiredAt,
    }).from(messages).where(scope).orderBy(desc(messages.createdAt), desc(messages.key)).limit(1),
    db().select({ expired: messages.expiredAt, created: messages.createdAt }).from(messages).where(and(scope, isNotNull(messages.expiredAt)))
      .orderBy(desc(messages.expiredAt)).limit(1),
  ]);
  const unconfirmed = kind === "slack" && Boolean(failure?.expired && failure.expired.getTime() - failure.created.getTime() < day);
  return row ? { ...row, expiredFailure: Boolean(failure), unconfirmed } : undefined;
}

export async function stopOldMessages(at: Date): Promise<void> {
  await db().update(messages).set({ payload: null, leaseUntil: null, expiredAt: at }).where(and(
    isNotNull(messages.payload), isNull(messages.sentAt),
    or(lte(messages.createdAt, new Date(at.getTime() - day)),
      and(eq(messages.kind, "slack"), lte(messages.leaseUntil, at))),
    or(isNull(messages.leaseUntil), lte(messages.leaseUntil, at)),
  ));
}

export async function cancelPendingAlerts(recipientId: string) {
  await db().update(messages).set({ payload: null })
    .where(and(isNull(messages.sentAt), like(messages.key, `alert/${recipientId}/%`)));
}

export async function cancelPendingJobAlerts(jobId: string, due?: Date) {
  await db().update(messages).set({ payload: null })
    .where(and(eq(messages.kind, "alert"), isNull(messages.sentAt), like(messages.key, `alert/%/job/${jobId}/${due?.getTime() ?? "%"}`)));
}

export async function emailWasSent(key: string) {
  const rows = await db().select({ key: messages.key }).from(messages).where(and(eq(messages.key, key), isNotNull(messages.sentAt)));
  return rows.length > 0;
}

export async function cancelPendingIntegration(key: string) {
  await db().update(messages).set({ payload: null })
    .where(and(eq(messages.key, key), inArray(messages.kind, integrationKinds), isNull(messages.sentAt)));
}

export async function cancelPendingFormAlerts(formId: string, issueAt?: Date) {
  await db().update(messages).set({ payload: null }).where(and(eq(messages.kind, "alert"), isNull(messages.sentAt),
    like(messages.key, `alert/%/form/${formId}/${issueAt ? `${issueAt.getTime()}/open` : "%"}`),
  ));
}

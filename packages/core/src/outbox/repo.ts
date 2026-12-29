import { and, asc, eq, gt, isNotNull, isNull, like, lte, ne, or, sql } from "drizzle-orm";
import { db, transaction } from "../providers";
import { messages } from "./schema";
import type { MessageKind } from "./types";

const day = 86_400_000;

export async function insertMessage(key: string, kind: MessageKind, destination: string, payload: string, at: Date, nextAt = at): Promise<void> {
  await db().insert(messages).values({ key, kind, destination, payload, nextAt, createdAt: at }).onConflictDoNothing();
}

export function claimMessage(at: Date, key?: string, holdAlerts = false) {
  return transaction(async () => {
    const [candidate] = await db().select({ key: messages.key }).from(messages).where(and(
      key === undefined ? undefined : eq(messages.key, key),
      holdAlerts ? ne(messages.kind, "alert") : undefined,
      isNotNull(messages.payload), isNull(messages.sentAt), lte(messages.nextAt, at),
      gt(messages.createdAt, new Date(at.getTime() - day)),
      or(isNull(messages.leaseUntil), lte(messages.leaseUntil, at)),
    )).orderBy(asc(messages.nextAt)).limit(1).for("update", { skipLocked: true });
    if (!candidate) return undefined;
    const rows = await db().update(messages).set({
      leaseUntil: new Date(at.getTime() + 60_000), tries: sql`${messages.tries} + 1`,
    }).where(eq(messages.key, candidate.key)).returning();
    return rows[0];
  });
}

export async function finishMessage(key: string, attempt: number, result: { sentAt: Date } | { nextAt: Date }): Promise<void> {
  const state = "sentAt" in result ? { ...result, payload: null } : result;
  await db().update(messages).set({ ...state, leaseUntil: null })
    .where(and(eq(messages.key, key), eq(messages.tries, attempt), isNull(messages.sentAt)));
}

export async function stopOldMessages(at: Date): Promise<void> {
  await db().update(messages).set({ payload: null, leaseUntil: null }).where(and(
    isNotNull(messages.payload), isNull(messages.sentAt),
    lte(messages.createdAt, new Date(at.getTime() - day)),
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

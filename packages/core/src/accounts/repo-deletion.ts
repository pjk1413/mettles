import { and, asc, eq, lte } from "drizzle-orm";
import { db } from "../providers";
import { authDeletions } from "./schema";

export async function authDeletionPending(authId: string) {
  const [row] = await db().select({ authId: authDeletions.authId }).from(authDeletions).where(eq(authDeletions.authId, authId));
  return Boolean(row);
}

export async function queueAuthDeletion(authId: string, at: Date) {
  await db().insert(authDeletions).values({ authId, nextAt: at }).onConflictDoNothing();
}

export async function dueAuthDeletion(at: Date, authId?: string) {
  const [row] = await db().select().from(authDeletions)
    .where(and(lte(authDeletions.nextAt, at), authId ? eq(authDeletions.authId, authId) : undefined))
    .orderBy(asc(authDeletions.nextAt)).limit(1).for("update", { skipLocked: true });
  return row;
}

export async function finishAuthDeletion(authId: string) {
  await db().delete(authDeletions).where(eq(authDeletions.authId, authId));
}

export async function deferAuthDeletion(authId: string, attempts: number, nextAt: Date) {
  await db().update(authDeletions).set({ attempts, nextAt }).where(eq(authDeletions.authId, authId));
}

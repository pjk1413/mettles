import { eq, lte, sql } from "drizzle-orm";
import { db } from "../providers";
import { rateLimits, switches } from "./schema";

export async function readSwitch(name: string): Promise<boolean> {
  const [row] = await db().select().from(switches).where(eq(switches.name, name));
  return row?.enabled ?? true;
}

export async function writeSwitch(name: string, enabled: boolean): Promise<void> {
  await db().insert(switches).values({ name, enabled }).onConflictDoUpdate({ target: switches.name, set: { enabled } });
}

export async function lockCounter(key: string, expiresAt: Date): Promise<number> {
  const [locked] = await db().insert(rateLimits).values({ key, expiresAt, count: 0 })
    .onConflictDoUpdate({ target: rateLimits.key, set: { count: sql`${rateLimits.count}` } }).returning({ count: rateLimits.count });
  return locked!.count;
}

export async function increment(key: string): Promise<void> {
  await db().update(rateLimits).set({ count: sql`${rateLimits.count} + 1` }).where(eq(rateLimits.key, key));
}

export async function deleteOldCounters(now: Date): Promise<number> {
  const deleted = await db().delete(rateLimits).where(lte(rateLimits.expiresAt, now)).returning({ key: rateLimits.key });
  return deleted.length;
}

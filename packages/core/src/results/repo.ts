import { and, asc, eq, gt, gte, lt, lte, or, sql } from "drizzle-orm";
import { db, transaction } from "../providers";
import { resultParts, results } from "./schema";
import { tools, type PartValue, type ResultTool } from "./types";

const maxAttempts = 3;

export async function insertResult(keyHash: string, domain: string, createdAt: Date, expiresAt: Date): Promise<void> {
  const [result] = await db().insert(results).values({ keyHash, domain, createdAt, expiresAt }).returning({ id: results.id });
  await db().insert(resultParts).values(tools.map(tool => ({ resultId: result!.id, tool })));
}

export async function findResult(keyHash: string, at: Date) {
  const [result] = await db().select().from(results).where(and(eq(results.keyHash, keyHash), gt(results.expiresAt, at)));
  return result;
}

export function partsFor(resultId: string) {
  return db().select({ tool: resultParts.tool, status: resultParts.status, value: resultParts.value, selector: resultParts.selector })
    .from(resultParts).where(eq(resultParts.resultId, resultId));
}

function due(at: Date) {
  return or(eq(resultParts.status, "waiting"), and(eq(resultParts.status, "running"), lte(resultParts.leaseUntil, at)));
}

export async function claimDue(at: Date, leaseUntil: Date, limit: number) {
  return transaction(async () => {
    const candidates = await db().select({ resultId: results.id, domain: results.domain, tool: resultParts.tool })
      .from(resultParts).innerJoin(results, eq(resultParts.resultId, results.id))
      .where(and(due(at), gt(results.expiresAt, at))).orderBy(asc(results.createdAt), asc(resultParts.tool)).limit(limit)
      .for("update", { of: resultParts, skipLocked: true });
    const reserved = [];
    for (const work of candidates) reserved.push({ ...work, lease: await claim(work.resultId, work.tool, at, leaseUntil) });
    return reserved;
  });
}

/** Conditional writes fence simultaneous visitors and a previous holder of a timed-out lease. */
export async function claim(resultId: string, tool: ResultTool, at: Date, leaseUntil: Date) {
  return transaction(async () => {
    const eligible = and(eq(resultParts.resultId, resultId), eq(resultParts.tool, tool), due(at));
    const [claim] = await db().update(resultParts).set({
      status: "running", leaseUntil, attempts: sql`${resultParts.attempts} + 1`, leaseRevision: sql`${resultParts.leaseRevision} + 1`,
    }).where(and(eligible, lt(resultParts.attempts, maxAttempts))).returning({
      attempt: resultParts.attempts, revision: resultParts.leaseRevision, selector: resultParts.selector,
    });
    if (claim) return { state: "claimed" as const, ...claim };
    const exhausted = await db().update(resultParts).set({
      status: "done", leaseUntil: null, value: { tool: "unavailable" },
    }).where(and(eligible, gte(resultParts.attempts, maxAttempts))).returning({ tool: resultParts.tool });
    return { state: exhausted.length ? "exhausted" as const : "busy" as const };
  });
}

export async function finish(resultId: string, tool: ResultTool, attempt: number, revision: number, value: PartValue | null): Promise<boolean> {
  const retry = !value && attempt < maxAttempts;
  const changed = await db().update(resultParts).set({
    status: retry ? "waiting" : "done", leaseUntil: null,
    value: retry ? null : value ?? { tool: "unavailable" },
  }).where(and(
    eq(resultParts.resultId, resultId), eq(resultParts.tool, tool), eq(resultParts.attempts, attempt),
    eq(resultParts.leaseRevision, revision), eq(resultParts.status, "running"),
  )).returning({ tool: resultParts.tool });
  return changed.length > 0;
}

export async function removeExpired(at: Date): Promise<number> {
  const deleted = await db().delete(results).where(lte(results.expiresAt, at)).returning({ id: results.id });
  return deleted.length;
}

export async function resetPart(resultId: string, tool: ResultTool, selector?: string): Promise<boolean> {
  const changed = await db().update(resultParts).set({
    status: "waiting", attempts: 0, value: null, leaseUntil: null,
    ...(selector === undefined ? {} : { selector }),
  }).where(and(eq(resultParts.resultId, resultId), eq(resultParts.tool, tool), eq(resultParts.status, "done")))
    .returning({ tool: resultParts.tool });
  return changed.length > 0;
}

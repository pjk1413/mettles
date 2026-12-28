import { FreeCheckLimit, freeChecksEnabled, reserveCheck } from "../limits";
import { callChecker, now, transaction } from "../providers";
import { claim, claimDue, findResult, finish, partsFor, resetPart } from "./repo";
import { hashKey, keyStatus } from "./service-key";
import { tools, type PartValue, type ResultTool } from "./types";

const leaseMs = 120_000;
type Work = { resultId: string; domain: string; tool: ResultTool };

async function completePart(
  { resultId, domain, tool }: Work, { attempt, revision, selector }: { attempt: number; revision: number; selector: string | null },
): Promise<boolean> {
  let value: PartValue | null = null;
  try {
    if (tool === "mail") value = { tool, data: await callChecker(tool, domain, selector ?? undefined) };
    else if (tool === "domain") value = { tool, data: await callChecker(tool, domain) };
    else if (tool === "links") value = { tool, data: await callChecker(tool, domain) };
    else value = { tool, data: await callChecker(tool, domain) };
  } catch {
    // A failed service call may be retried by the browser or the next worker tick.
  }
  return finish(resultId, tool, attempt, revision, value);
}

async function doPart(work: Work): Promise<boolean> {
  const at = now();
  const acquired = await claim(work.resultId, work.tool, at, new Date(at.getTime() + leaseMs));
  if (acquired.state !== "claimed") return acquired.state === "exhausted";
  return completePart(work, acquired);
}

export async function runResultPart(key: string, tool?: ResultTool): Promise<boolean> {
  const at = now();
  if (keyStatus(key, at) !== "valid") return false;
  const row = await findResult(hashKey(key), at);
  if (!row) return false;
  if (tool) return doPart({ resultId: row.id, domain: row.domain, tool });
  const parts = await partsFor(row.id);
  const next = tools.find(name => parts.some(part => part.tool === name && part.status !== "done"));
  return next ? doPart({ resultId: row.id, domain: row.domain, tool: next }) : false;
}

export async function recheckResultPart(key: string, tool: ResultTool, visitor: string, selector?: string) {
  try {
    const admitted = await transaction(async () => {
      const at = now();
      if (keyStatus(key, at) !== "valid") return { state: "missing" as const };
      const row = await findResult(hashKey(key), at);
      if (!row) return { state: "missing" as const };
      if (!await freeChecksEnabled()) return { state: "off" as const };
      if (!await resetPart(row.id, tool, tool === "mail" ? selector : undefined)) return { state: "pending" as const };
      await reserveCheck(row.domain, visitor, at);
      return { state: "started" as const, work: { resultId: row.id, domain: row.domain, tool } };
    });
    if (admitted.state === "started") await doPart(admitted.work);
    return { state: admitted.state };
  } catch (error) {
    if (error instanceof FreeCheckLimit) return { state: "limited" as const, retrySeconds: error.retrySeconds };
    throw error;
  }
}

export async function runWaitingResults(): Promise<number> {
  let processed = 0;
  for (let batch = 0; batch < 4; batch++) {
    const at = now();
    const queued = await claimDue(at, new Date(at.getTime() + leaseMs), 4);
    if (!queued.length) break;
    const finished = await Promise.all(queued.map(work => work.lease.state === "claimed"
      ? completePart(work, work.lease)
      : work.lease.state === "exhausted"));
    processed += finished.filter(Boolean).length;
  }
  return processed;
}

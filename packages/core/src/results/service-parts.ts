import { callChecker, now } from "../providers";
import { claim, claimDue, findResult, finish, partsFor } from "./repo";
import { hashKey, keyStatus } from "./service-key";
import { tools, type PartValue, type ResultTool } from "./types";

const leaseMs = 120_000;
type Work = { resultId: string; domain: string; tool: ResultTool };

async function completePart({ resultId, domain, tool }: Work, attempt: number): Promise<boolean> {
  let value: PartValue | null = null;
  try {
    if (tool === "mail") value = { tool, data: await callChecker(tool, domain) };
    else if (tool === "domain") value = { tool, data: await callChecker(tool, domain) };
    else if (tool === "links") value = { tool, data: await callChecker(tool, domain) };
    else value = { tool, data: await callChecker(tool, domain) };
  } catch {
    // A failed service call may be retried by the browser or the next worker tick.
  }
  return finish(resultId, tool, attempt, value);
}

async function doPart(work: Work): Promise<boolean> {
  const at = now();
  const acquired = await claim(work.resultId, work.tool, at, new Date(at.getTime() + leaseMs));
  if (acquired.state !== "claimed") return acquired.state === "exhausted";
  return completePart(work, acquired.attempt);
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

export async function runWaitingResults(): Promise<number> {
  let processed = 0;
  for (let batch = 0; batch < 4; batch++) {
    const at = now();
    const queued = await claimDue(at, new Date(at.getTime() + leaseMs), 4);
    if (!queued.length) break;
    const finished = await Promise.all(queued.map(work => work.lease.state === "claimed"
      ? completePart(work, work.lease.attempt)
      : work.lease.state === "exhausted"));
    processed += finished.filter(Boolean).length;
  }
  return processed;
}

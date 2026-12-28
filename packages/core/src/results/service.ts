import { FreeCheckLimit, freeChecksEnabled, reserveCheck } from "../limits";
import { now, transaction } from "../providers";
import { findResult, insertResult, partsFor, removeExpired } from "./repo";
import { generateKey, hashKey, keyStatus, lifetime } from "./service-key";
import { tools, type ResultLookup, type StartResult } from "./types";

export async function startResult(domain: string, visitor: string): Promise<StartResult> {
  try {
    return await transaction(async () => {
      if (!await freeChecksEnabled()) return { state: "off" };
      const at = now();
      await reserveCheck(domain, visitor, at);
      const key = generateKey(at);
      await insertResult(hashKey(key), domain, at, new Date(at.getTime() + lifetime));
      return { state: "started", key };
    });
  } catch (error) {
    if (error instanceof FreeCheckLimit) return { state: "limited", retrySeconds: error.retrySeconds };
    throw error;
  }
}

export async function lookupResult(key: string): Promise<ResultLookup> {
  const at = now();
  const state = keyStatus(key, at);
  if (state !== "valid") return { state };
  const row = await findResult(hashKey(key), at);
  if (!row) return { state: "missing" };
  const parts = await partsFor(row.id);
  return {
    state: "ready",
    result: { domain: row.domain, createdAt: row.createdAt, parts: parts.sort((a, b) => tools.indexOf(a.tool) - tools.indexOf(b.tool)) },
  };
}

export function purgeResults(): Promise<number> {
  return removeExpired(now());
}

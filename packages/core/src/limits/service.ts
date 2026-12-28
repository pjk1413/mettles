import { isIP } from "node:net";
import { checkDigest, now, transaction } from "../providers";
import { deleteOldCounters, increment, lockCounter, readSwitch, writeSwitch } from "./repo";

const minute = 60_000;
const name = "free_checks";

export class FreeCheckLimit extends Error {
  constructor(readonly retrySeconds: number) {
    super("Free check limit reached.");
  }
}

export function freeChecksEnabled(): Promise<boolean> {
  return readSwitch(name);
}

export function setFreeChecksEnabled(enabled: boolean): Promise<void> {
  return writeSwitch(name, enabled);
}

export function visitorAddress(forwarded: string | null): string {
  const candidate = forwarded?.split(",").at(-1)?.trim() ?? "";
  return isIP(candidate) ? candidate : "local";
}

export function reserveCheck(domain: string, visitor: string, at: Date): Promise<void> {
  const buckets = [
    { name: "visitor-quarter", target: visitor, duration: 15 * minute, cap: 10 },
    { name: "visitor-day", target: visitor, duration: 1440 * minute, cap: 60 },
    { name: "domain-hour", target: domain, duration: 60 * minute, cap: 30 },
  ].map(bucket => {
    const start = Math.floor(at.getTime() / bucket.duration) * bucket.duration;
    return {
      key: checkDigest("limit", `${bucket.name}\0${start}\0${bucket.target}`),
      until: new Date(start + bucket.duration),
      cap: bucket.cap,
    };
  }).sort((a, b) => a.key.localeCompare(b.key));

  return transaction(async () => {
    let until = 0;
    for (const bucket of buckets) {
      if (await lockCounter(bucket.key, bucket.until) >= bucket.cap) until = Math.max(until, bucket.until.getTime());
    }
    if (until) throw new FreeCheckLimit(Math.ceil((until - at.getTime()) / 1000));
    for (const bucket of buckets) await increment(bucket.key);
  });
}

export function purgeCheckLimits(): Promise<number> {
  return deleteOldCounters(now());
}

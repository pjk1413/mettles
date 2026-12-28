import { createHash, timingSafeEqual } from "node:crypto";

/** Compares two secrets without leaking where they differ. A missing value never matches. */
export function sameSecret(given: string | undefined, expected: string): boolean {
  if (!given) return false;
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(given), digest(expected));
}

import { parseDomain } from "@mettles/checks";
import { visitorAddress } from "@mettles/core/limits";
import { startResult } from "@mettles/core/results";

export function requestFreeCheck(value: string, headers: Headers) {
  const domain = parseDomain(value);
  if (!domain.ok) return Promise.resolve({ state: "invalid" as const, reason: domain.reason });
  return startResult(domain.domain, visitorAddress(headers.get("x-forwarded-for")));
}

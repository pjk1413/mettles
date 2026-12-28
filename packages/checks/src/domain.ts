import { domainToASCII } from "node:url";

export type ParsedDomain = { ok: true; domain: string } | { ok: false; reason: "empty" | "no_ending" | "not_a_domain" };

const LABEL = /^(?!-)[a-z0-9-]{1,63}(?<!-)$/;

/** Accepts what people paste ("https://Www.Example.com/about") and returns a bare lowercase host name. */
export function parseDomain(input: string): ParsedDomain {
  const text = input.trim().replace(/^[a-z][a-z0-9+.-]*:\/\//i, "").replace(/[/?#].*$/, "").replace(/\.$/, "");
  if (!text) return { ok: false, reason: "empty" };
  if (/[\s@:]/.test(text)) return { ok: false, reason: "not_a_domain" };
  const domain = domainToASCII(text).toLowerCase();
  if (!domain || domain.length > 253) return { ok: false, reason: "not_a_domain" };
  const labels = domain.split(".");
  if (labels.length < 2) return { ok: false, reason: "no_ending" };
  // A numeric ending means an IP address, which is never a site we check.
  if (!labels.every((label) => LABEL.test(label)) || /^\d+$/.test(labels.at(-1)!)) return { ok: false, reason: "not_a_domain" };
  return { ok: true, domain };
}

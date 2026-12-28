import { isIP } from "node:net";
import { answersForName, dnsOwner } from "../net/answers";
import { dnsName, finding } from "./records";
import type { Lookup, MailFinding } from "./types";

export async function checkMx(domain: string, dns: Lookup): Promise<MailFinding> {
  const response = await dns(domain, "MX");
  if (!response.ok) return finding("mx", "unknown", "mx_lookup_unknown");
  const records = answersForName(domain, response.value.answers).flatMap(answer => answer.type === "MX" ? [answer.data] : []);
  if (records.length === 0) return finding("mx", "advice", "mx_missing");
  const raw = records.map(({ preference, exchange }) => `${preference} ${exchange || "."}`);
  const parts = raw.map(value => ({ code: "exchange", value }));
  const details = { raw, parts };
  const empty = records.filter(({ exchange }) => exchange === "." || exchange === "");
  if (empty.length) {
    return records.length === 1 && empty[0]?.preference === 0
      ? finding("mx", "pass", "mx_no_mail", details)
      : finding("mx", "problem", "mx_invalid_null", details);
  }

  const hosts = new Set(records.map(({ exchange }) => dnsOwner(exchange)));
  let alias = false;
  for (const host of hosts) {
    if (isIP(host) || !dnsName(host)) return finding("mx", "problem", "mx_invalid_host", details);
    const [aliasResult, ipv4, ipv6] = await Promise.all([dns(host, "CNAME"), dns(host, "A"), dns(host, "AAAA")]);
    if (!aliasResult.ok || !ipv4.ok || !ipv6.ok) return finding("mx", "unknown", "mx_lookup_unknown", details);
    const answers = answersForName(host, [...aliasResult.value.answers, ...ipv4.value.answers, ...ipv6.value.answers]);
    if (!answers.some(answer => answer.type === "A" || answer.type === "AAAA")) return finding("mx", "problem", "mx_no_address", details);
    alias ||= answers.some(answer => answer.type === "CNAME" && dnsOwner(answer.name) === host);
  }
  return alias ? finding("mx", "advice", "mx_alias", details) : finding("mx", "pass", "mx_valid", details);
}

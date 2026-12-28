import { txtRecords } from "../net/answers";
import { getDomain } from "tldts";
import { finding, tags } from "./records";
import type { Lookup, MailFinding } from "./types";

async function readDmarc(domain: string, dns: Lookup) {
  const name = `_dmarc.${domain}`;
  const result = await dns(name, "TXT");
  if (!result.ok) return undefined;
  return txtRecords(name, result.value.answers).filter(({ text }) => /^v *= *dmarc1(?= *;| *$)/i.test(text));
}

function policyValue(value?: string): MailFinding["policy"] {
  const policy = value?.toLowerCase();
  return policy === "none" || policy === "quarantine" || policy === "reject" ? policy : undefined;
}

export async function checkDmarc(domain: string, dns: Lookup): Promise<MailFinding> {
  let records = await readDmarc(domain, dns);
  if (!records) return finding("dmarc", "unknown", "dmarc_lookup_unknown");
  let inheritedFrom: string | undefined;
  if (!records.length) {
    const parent = getDomain(domain, { allowPrivateDomains: true });
    if (parent && parent !== domain) {
      records = await readDmarc(parent, dns);
      if (!records) return finding("dmarc", "unknown", "dmarc_lookup_unknown");
      if (records.length) inheritedFrom = parent;
    }
  }
  const raw = records.map(record => record.text);
  const details = { raw, inheritedFrom };
  if (records.length === 0) return finding("dmarc", "problem", "dmarc_missing");
  if (records.length > 1) return finding("dmarc", "problem", "dmarc_multiple", details);

  const record = records[0]!;
  const parsed = record.valid ? tags(record.text) : undefined;
  const p = policyValue(parsed?.tags.get("p"));
  if (!p) return finding("dmarc", "problem", "dmarc_invalid_policy", { ...details, parts: parsed?.parts ?? [] });
  const sp = inheritedFrom ? parsed?.tags.get("sp") : undefined;
  const policy = sp === undefined ? p : policyValue(sp);
  const result = { ...details, policy, parts: parsed?.parts ?? [] };
  if (!policy) return finding("dmarc", "problem", "dmarc_invalid_policy", result);
  if (policy === "none") return finding("dmarc", "advice", "dmarc_watch_only", result);
  if (!parsed?.tags.get("rua")) return finding("dmarc", "advice", "dmarc_no_reports", result);
  return finding("dmarc", "pass", "dmarc_valid", result);
}

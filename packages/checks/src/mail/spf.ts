import { txtRecords } from "../net/answers";
import { finding } from "./records";
import { parseSpf } from "./spf-syntax";
import type { Lookup, MailFinding, MailPart } from "./types";

const limit = 10;
type Terms = NonNullable<ReturnType<typeof parseSpf>>;
type Policy = { all?: "+" | "-" | "~" | "?"; openInclude: boolean };
type WalkError = { error: "spf_lookup_unknown" | "spf_lookup_limit" | "spf_loop" | "spf_include_invalid" };

export function isSpfRecord(text: string) {
  return /^v=spf1(?=\s|$)/i.test(text);
}

async function readSpf(domain: string, dns: Lookup) {
  const response = await dns(domain, "TXT");
  if (!response.ok) return undefined;
  return txtRecords(domain, response.value.answers).filter(({ text }) => isSpfRecord(text));
}

function partCode(term: Terms[number]): string {
  if (term.all === "+") return "all_allow";
  if (term.all === "-") return "all_reject";
  if (term.all === "~") return "all_softfail";
  if (term.all === "?") return "all_neutral";
  return term.name;
}

export async function checkSpf(domain: string, dns: Lookup): Promise<MailFinding> {
  const records = await readSpf(domain, dns);
  if (!records) return finding("spf", "unknown", "spf_lookup_unknown");
  if (records.length === 0) return finding("spf", "problem", "spf_missing");
  const raw = records.map(record => record.text);
  if (records.length > 1) return finding("spf", "problem", "spf_multiple", { raw });
  const record = records[0]!;
  const terms = record.valid && parseSpf(record.text);
  if (!terms) return finding("spf", "problem", "spf_invalid", { raw });

  const parts: MailPart[] = [{ code: "version", value: record.text.slice(0, 6) }];
  parts.push(...terms.map(term => ({ code: partCode(term), value: term.value })));
  let lookups = 0;
  let lookupsAtLeast = false;
  const active = new Set([domain]);

  async function walk(level: Terms): Promise<Policy | WalkError> {
    lookups += level.filter(term => term.counts).length;
    if (lookups > limit) {
      lookupsAtLeast = level.some(term => term.next !== undefined);
      return { error: "spf_lookup_limit" };
    }
    const firstAll = level.findIndex(term => term.all);
    const all = level[firstAll]?.all;
    let openInclude = false;
    let redirect: Policy | undefined;
    for (const [index, term] of level.entries()) {
      if (!term.next) continue;
      if (term.next.includes("%")) return { error: "spf_lookup_unknown" };
      const target = term.next.toLowerCase().replace(/\.$/, "");
      if (active.has(target)) return { error: "spf_loop" };
      const nested = await readSpf(target, dns);
      if (!nested) return { error: "spf_lookup_unknown" };
      const child = nested.length === 1 && nested[0]?.valid && parseSpf(nested[0].text);
      if (!child) return { error: "spf_include_invalid" };
      active.add(target);
      const result = await walk(child);
      active.delete(target);
      if ("error" in result) {
        if (result.error === "spf_lookup_limit" && level.slice(index + 1).some(candidate => candidate.next)) lookupsAtLeast = true;
        return result;
      }
      if (term.name === "redirect") redirect = result;
      if (term.name === "include" && term.positive && (firstAll < 0 || index < firstAll)) {
        openInclude ||= result.all === "+" || result.openInclude;
      }
    }
    return { all: all ?? redirect?.all, openInclude: openInclude || (all === undefined && !!redirect?.openInclude) };
  }

  const outcome = await walk(terms);
  if ("error" in outcome && outcome.error === "spf_lookup_unknown") return finding("spf", "unknown", outcome.error, { raw, parts });
  const details = { raw, parts, lookups, ...(lookupsAtLeast ? { lookupsAtLeast } : {}) };
  if ("error" in outcome) return finding("spf", "problem", outcome.error, details);
  if (outcome.all === "+" || outcome.openInclude) return finding("spf", "problem", "spf_all_open", details);
  if (outcome.all === "?") return finding("spf", "advice", "spf_all_neutral", details);
  if (!outcome.all) return finding("spf", "advice", "spf_all_missing", details);
  return finding("spf", "pass", "spf_valid", details);
}

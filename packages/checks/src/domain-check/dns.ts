import { answersForName, dnsOwner, txtChunks } from "../net/answers";
import type { Network, NetResult, DnsResponse } from "../net";
import { recordTypes, type Authority, type DomainFinding, type RecordSets, type RecordType } from "./types";

function recordValues(name: string, type: RecordType, result: NetResult<DnsResponse>): string[] | null {
  if (!result.ok) return null;
  const { answers } = result.value;
  let values: string[];
  if (type === "TXT") {
    const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
    try {
      values = txtChunks(name, answers).map(parts => decoder.decode(Buffer.concat(parts)));
    } catch {
      return null;
    }
  } else {
    values = answersForName(name, answers).flatMap(answer => {
      if (answer.type === type && (answer.type === "A" || answer.type === "AAAA")) return [answer.data];
      if (answer.type === type && (answer.type === "CNAME" || answer.type === "NS")) return [dnsOwner(answer.data)];
      return [];
    });
  }
  return [...new Set(values)].sort();
}

export async function readDns(domain: string, lookup: Network["dns"], signal: AbortSignal): Promise<RecordSets> {
  const pairs = await Promise.all(recordTypes.map(async type => [type, recordValues(domain, type, await lookup(domain, type, signal))] as const));
  return Object.fromEntries(pairs) as RecordSets;
}

export async function checkAuthorities(
  domain: string, names: string[], network: Network, signal: AbortSignal,
): Promise<{ finding: DomainFinding; authorities: Authority[] }> {
  const authorities: Authority[] = [];
  for (const name of names) {
    const soa = await network.dnsAt(name, domain, "SOA", signal);
    const [serial] = soa.ok ? answersForName(domain, soa.value.answers).flatMap(answer => answer.type === "SOA" ? [answer.data.serial] : []) : [];
    authorities.push({ name, serial: serial ?? null, records: null });
  }
  const result = (status: DomainFinding["status"], code: string) => ({ finding: { kind: "name_servers" as const, status, code }, authorities });
  if (authorities.length === 0) return result("unknown", "dns_no_answer");
  const hasSerials = authorities.every(server => server.serial !== null);
  if (hasSerials && authorities.every(server => server.serial === authorities[0]?.serial)) return result("pass", "dns_agree");

  for (const server of authorities) {
    server.records = await readDns(domain, (name, type) => network.dnsAt(server.name, name, type, signal), signal);
  }
  const hasRecords = authorities.every(server => server.records?.NS?.length && Object.values(server.records).every(value => value !== null));
  if (hasRecords) {
    const same = authorities.every(server => JSON.stringify(server.records) === JSON.stringify(authorities[0]?.records));
    return same ? result("pass", "dns_agree") : result("problem", "dns_disagree");
  }
  return hasSerials ? result("problem", "dns_disagree") : result("unknown", "dns_no_answer");
}

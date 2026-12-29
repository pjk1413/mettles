import { isSpfRecord } from "@mettles/checks/mail";
import { callChecker } from "../providers";
import type { Readings } from "./types";

function parts(values: string[] | null) {
  // PostgreSQL JSONB cannot represent a zero byte in a string.
  if (values === null || values.some(value => value.includes("\u0000"))) return null;
  return { type: "records" as const, values: [...new Set(values)].sort() };
}

async function records(domain: string, selector?: string): Promise<Readings> {
  const [mail, dns] = await Promise.allSettled([callChecker("mail", domain, selector), callChecker("watch-records", domain)]);
  const readings: Readings = {};
  if (mail.status === "fulfilled") {
    for (const finding of mail.value.findings) {
      if (finding.status === "unknown" || finding.status === "not_checked") continue;
      const values = finding.kind === "mx" ? finding.raw.map(value => value.toLowerCase().replace(/(\S)\.$/u, "$1")) : finding.raw;
      const reading = parts(values);
      if (reading) readings[finding.kind] = {
        ...reading,
        ...(finding.kind !== "mx" && finding.status === "problem" ? { problem: finding.code } : {}),
      };
    }
  }
  if (dns.status === "fulfilled") {
    const { NS, A, AAAA, CNAME, TXT } = dns.value;
    Object.assign(readings, { ns: parts(NS), a: parts(A), aaaa: parts(AAAA), cname: parts(CNAME), txt: parts(TXT?.filter(value => !isSpfRecord(value)) ?? null) });
  }
  return readings;
}

async function web(domain: string): Promise<Readings> {
  const result = await callChecker("watch-web", domain);
  const url = result.finalUrl ? new URL(result.finalUrl) : null;
  const code = result.availability.code;
  const available = result.availability.status === "pass";
  const down = code === "no_address" || code === "connection_refused" || code === "site_timeout" || (result.statusCode ?? 0) >= 500;
  return {
    redirects: url && { type: "redirect", host: url.hostname, path: url.pathname, hops: result.hops.length, protocol: url.protocol },
    availability: available || down ? { type: "availability", available, code, status: result.statusCode } : null,
  };
}

async function certificate(domain: string): Promise<Readings> {
  const result = await callChecker("watch-certificate", domain);
  const value = result.certificate;
  if (!value) return {};
  return { certificate: {
    type: "certificate", validFrom: value.validFrom, validTo: value.validTo,
    problem: ["cert_wrong_name", "cert_untrusted", "cert_expired"].includes(result.finding.code) ? result.finding.code : null,
  } };
}

async function security(domain: string): Promise<Readings> {
  const result = await callChecker("security", domain);
  if (result.code !== "security_checked") return {};
  const headers = result.findings.map(header => header.value?.includes("\u0000") ? { ...header, value: header.value.replaceAll("\u0000", "�") } : header);
  return { security: { type: "security", headers } };
}

export const readMonitor = { records, web, certificate, security };

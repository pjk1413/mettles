import type { IncomingHttpHeaders } from "node:http";
import { z } from "zod";
import type { Network } from "../net";
import { safeReadPath } from "../net/read-path";
import type { Status } from "../types";

export const securityInput = z.strictObject({ url: z.string().min(1).max(2048) });

const names = [
  "strict-transport-security", "content-security-policy", "x-content-type-options",
  "referrer-policy", "permissions-policy", "frame-protection",
] as const;
const minimumHsts = 180 * 24 * 60 * 60;
type HeaderName = typeof names[number];

export type HeaderFinding = {
  name: HeaderName;
  status: Extract<Status, "pass" | "problem" | "advice">;
  code: string;
  value: string | null;
  source: string | null;
  maxAge?: number | null;
};

export type SecurityResult = {
  pageUrl: string | null;
  status: Status;
  code: string;
  problems: number;
  findings: HeaderFinding[];
};

function value(headers: IncomingHttpHeaders, name: string): string {
  const raw = headers[name];
  return (Array.isArray(raw) ? raw.join(", ") : raw)?.trim() ?? "";
}

function inspect(headers: IncomingHttpHeaders, name: HeaderName): HeaderFinding {
  if (name === "frame-protection") {
    const xfo = value(headers, "x-frame-options");
    const csp = value(headers, "content-security-policy");
    const ancestors = csp.split(/[;,]/).map(part => part.trim()).find(part => /^frame-ancestors\s+\S/i.test(part));
    if (ancestors) {
      const unrestricted = ancestors.split(/\s+/).slice(1).includes("*");
      return { name, status: unrestricted ? "advice" : "pass", code: unrestricted ? "frame_unrestricted" : "header_present",
        value: ancestors, source: "content-security-policy" };
    }
    if (/^(DENY|SAMEORIGIN)$/i.test(xfo)) return { name, status: "pass", code: "header_present", value: xfo, source: "x-frame-options" };
    return { name, status: "problem", code: "header_missing", value: null, source: null };
  }

  const raw = value(headers, name);
  if (!raw) return { name, status: "problem", code: "header_missing", value: null, source: null };
  if (name === "strict-transport-security") {
    const matched = /(?:^|;)\s*max-age\s*=\s*(?:"([0-9]+)"|([0-9]+))\s*(?:;|$)/i.exec(raw);
    const seconds = Number(matched?.[1] ?? matched?.[2]);
    const maxAge = Number.isSafeInteger(seconds) ? seconds : null;
    if (maxAge === null || maxAge < minimumHsts) return { name, status: "advice", code: "hsts_weak", value: raw, source: name, maxAge };
    return { name, status: "pass", code: "header_present", value: raw, source: name, maxAge };
  }
  return { name, status: "pass", code: "header_present", value: raw, source: name };
}

export async function checkSecurity({ url }: z.infer<typeof securityInput>, network: Network, signal?: AbortSignal): Promise<SecurityResult> {
  const result = await network.request(url, { signal, headersOnly: true, allowUrl: safeReadPath });
  const unknown = (code: string, pageUrl: string | null): SecurityResult => ({ pageUrl, status: "unknown", code, problems: 0, findings: [] });
  if (!result.ok) return unknown("security_page_unavailable", null);
  const { url: pageUrl, status, headers } = result.value;
  if (!pageUrl.startsWith("https:")) return unknown("security_no_https", pageUrl);
  if (status < 200 || status >= 400) return unknown("security_page_unavailable", pageUrl);
  const findings = names.map(name => inspect(headers, name));
  const problems = findings.some(finding => finding.status === "problem") ? 1 : 0;
  const statusOfCheck = problems ? "problem" : findings.some(finding => finding.status === "advice") ? "advice" : "pass";
  return { pageUrl, status: statusOfCheck, code: "security_checked", problems, findings };
}

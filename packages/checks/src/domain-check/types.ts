import { z } from "zod";
import { parseDomain } from "../domain";
import type { RedirectHop } from "../net";
import type { Status } from "../types";

export const domainInput = z.strictObject({
  domain: z.string().max(1024).transform((value, ctx) => {
    const parsed = parseDomain(value);
    if (parsed.ok) return parsed.domain;
    ctx.addIssue({ code: "custom", message: "Enter a domain." });
    return z.NEVER;
  }),
});

export type DomainInput = z.infer<typeof domainInput>;
export type DomainKind = "name_servers" | "certificate" | "redirects" | "availability";
export type DomainFinding = { kind: DomainKind; status: Status; code: string };

export const recordTypes = ["A", "AAAA", "CNAME", "TXT", "NS"] as const;
export type RecordType = typeof recordTypes[number];
export type RecordSets = Record<RecordType, string[] | null>;
export type Authority = { name: string; serial: number | null; records: RecordSets | null };
export type CertificateData = {
  validFrom: string;
  validTo: string;
  issuer: string | null;
  names: string[];
  daysLeft: number;
};

export type DomainResult = {
  findings: DomainFinding[];
  records: RecordSets;
  authorities: Authority[];
  dnsProvider: string | null;
  certificate: CertificateData | null;
  hops: RedirectHop[];
  finalUrl: string | null;
  statusCode: number | null;
  elapsedMs: number;
};

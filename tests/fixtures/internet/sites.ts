import type { Answer, Question } from "dns-packet";

const siteAddresses = {
  "alpha.example": { v4: "93.184.216.34", v6: "2606:2800:220:1:248:1893:25c8:1946" },
  "beta.example": { v4: "93.184.216.35" },
  "gamma.example": { v4: "93.184.216.36" },
  "delta.example": { v4: "93.184.216.37" },
  "epsilon.example": { v4: "93.184.216.38" },
  "html.example": { v4: "93.184.216.39" },
  "northpine.example": { v4: "93.184.216.34" },
  "www.northpine.example": { v4: "93.184.216.35" },
} satisfies Record<string, { v4: string; v6?: string }>;

export type DnsReply = { answers?: Answer[]; rcode?: 0 | 2 | 3; delayMs?: number; drop?: boolean; truncated?: boolean };

export function defaultDns({ name, type }: Question): DnsReply {
  const site = (siteAddresses as Record<string, { v4: string; v6?: string }>)[name];
  if (!site) return { rcode: 3 };
  if (type === "A") return { answers: [{ name, type, ttl: 60, data: site.v4 }] };
  if (type === "AAAA" && site.v6) return { answers: [{ name, type, ttl: 60, data: site.v6 }] };
  return { answers: [] };
}

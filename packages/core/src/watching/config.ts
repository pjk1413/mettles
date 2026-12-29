import type { MonitorKind, Signal } from "./types";

export const minute = 60_000;
export const day = 24 * 60 * minute;
export const undoDuration = 30 * day;
export const confirmationDelay = 4 * minute;
export const tickLimit = 4 * minute;
export const leaseDuration = 6 * minute;
export const intervals: Record<MonitorKind, number> = { records: 60 * minute, web: 15 * minute, certificate: day, links: day, "link-summary": day, security: day };
export const monitorKinds = ["records", "web", "certificate", "security"] as const;
export const signals: Record<MonitorKind, readonly Signal[]> = {
  records: ["mx", "ns", "spf", "dmarc", "dkim", "a", "aaaa", "cname", "txt"],
  web: ["redirects", "availability"],
  certificate: ["certificate"],
  links: [],
  "link-summary": [],
  security: ["security"],
};

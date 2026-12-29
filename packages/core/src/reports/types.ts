import { z } from "zod";

export const reportSectionNames = {
  mail: "Mail and DNS",
  web: "Certificate and availability",
  links: "Links",
  forms: "Forms",
  security: "Security headers",
} as const;
export type ReportSection = keyof typeof reportSectionNames;
const reportSections = Object.keys(reportSectionNames) as ReportSection[];

export const reportInput = z.object({
  siteId: z.uuid(),
  sections: z.array(z.enum(reportSections)).min(1).max(5),
});

export const publicReportKey = z.string().regex(/^[A-Za-z0-9_-]{43}$/u);

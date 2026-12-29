import { workspacePlan } from "../billing";
import { workspaceForms } from "../forms";
import { linkSiteStats } from "../link-pages";
import { checkDigest, now } from "../providers";
import { watchSiteDetail } from "../watching";
import { activeReportByDigest } from "./repo";
import { publicReportKey } from "./types";
import { reportContent } from "./service-summary";

export async function readClientReport(key: string) {
  if (!publicReportKey.safeParse(key).success) return null;
  const report = await activeReportByDigest(checkDigest("client-report", key));
  if (!report || await workspacePlan(report.workspaceId) !== "agency") return null;
  const { workspaceId, siteId, domain, sections, name, timeZone } = report;
  const [detail, links, forms] = await Promise.all([
    watchSiteDetail(workspaceId, domain),
    sections.includes("links") ? linkSiteStats(workspaceId, siteId) : null,
    sections.includes("forms") ? workspaceForms(workspaceId, siteId) : [],
  ]);
  if (!detail || detail.site.id !== siteId) return null;
  const publishedAt = now();
  return { domain, name, timeZone, publishedAt, ...reportContent(detail, sections, publishedAt, timeZone, links, forms) };
}

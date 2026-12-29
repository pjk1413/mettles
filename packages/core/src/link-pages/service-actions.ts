import {
  acceptResult, fenceLinkPage, ignoreResult, pageFor, pageMonitor, pageResults, pagesForSite,
  removePage, resultsForSite, setPageState, siteForLinks,
} from "./repo";
import type { LinkProblem } from "./types";

export async function linkPageIdentity(workspaceId: string, domain: string, id: string) {
  const site = await siteForLinks(workspaceId, domain);
  if (!site) return null;
  const page = await pageFor(workspaceId, site.id, id);
  if (!page) return null;
  const monitorId = await pageMonitor(workspaceId, site.id, id);
  return monitorId ? { siteId: site.id, monitorId } : null;
}

export async function confirmedLinkProblems(workspaceId: string, siteId: string) {
  const rows = await resultsForSite(workspaceId, siteId);
  const problems: LinkProblem[] = [];
  let latest = 0;
  for (const { result, page } of rows) {
    if (!result.confirmed || !result.confirmedAt) continue;
    latest = Math.max(latest, result.confirmedAt.getTime());
    problems.push({
      pageId: page.id, pageUrl: page.url, linkId: result.id, url: result.finding.url, text: result.finding.text,
      kind: result.confirmed.kind, statusCode: result.confirmed.statusCode ?? null, before: result.baselineUrl, after: result.confirmed.url ?? null,
    });
  }
  return { problems, checked: rows.length, latest };
}

export async function changeLinkDecision(
  workspaceId: string, siteId: string, pageId: string, linkId: string, decision: "ignore" | "expected",
) {
  const page = await pageFor(workspaceId, siteId, pageId);
  if (!page) return false;
  const link = (await pageResults(workspaceId, pageId)).find(item => item.id === linkId);
  if (!link?.confirmed) return false;
  if (decision === "ignore") {
    if (page.skip.length >= 200) return false;
    await setPageState(workspaceId, pageId, { skip: [...new Set([...page.skip, link.finding.url])] });
    await ignoreResult(workspaceId, pageId, link.id);
  } else {
    await acceptResult(workspaceId, pageId, link);
  }
  await fenceLinkPage(workspaceId, siteId, pageId);
  return true;
}

export { removePage as deleteLinkPage };

export async function linkSiteStats(workspaceId: string, siteId: string) {
  const [pages, results] = await Promise.all([pagesForSite(workspaceId, siteId), resultsForSite(workspaceId, siteId)]);
  return {
    pages: pages.length,
    total: results.length,
    problems: results.filter(row => row.result.confirmed).length,
    working: results.filter(row => row.result.finding.status === "pass" && !row.result.confirmed && !row.result.candidate).length,
    unknown: results.filter(row => row.result.finding.status === "unknown").length,
    pending: results.some(row => row.result.candidate),
  };
}

export type LinkSiteStats = Awaited<ReturnType<typeof linkSiteStats>>;

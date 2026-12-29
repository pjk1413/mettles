import {
  acceptResult, fenceLinkPage, ignoreResult, pageFor, pageMonitor, pageResults, pagesForSite,
  removePage, restoreExpectedResult, resultsForSite, setPageState, siteForLinks,
} from "./repo";
import type { ExpectedLink, LinkProblem } from "./types";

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
  if (!link?.confirmed || (decision === "expected" && link.confirmed.kind !== "new_destination")) return false;
  if (decision === "ignore") {
    if (page.skip.length >= 200) return false;
    await setPageState(workspaceId, pageId, { skip: [...new Set([...page.skip, link.finding.url])] });
    await ignoreResult(workspaceId, pageId, link.id);
  } else {
    await acceptResult(workspaceId, pageId, link);
  }
  await fenceLinkPage(workspaceId, siteId, pageId);
  return { expected: decision === "expected" ? {
    pageId, linkId, baselineDomain: link.baselineDomain, baselineUrl: link.baselineUrl, condition: link.confirmed,
  } : null };
}

export async function undoExpectedLink(workspaceId: string, siteId: string, saved: ExpectedLink, at: Date) {
  const page = await pageFor(workspaceId, siteId, saved.pageId);
  if (!page) return false;
  const link = (await pageResults(workspaceId, page.id)).find(item => item.id === saved.linkId);
  if (!link || link.confirmed || link.candidate || link.baselineDomain !== saved.condition.destination) return false;
  const stillMoved = link.finding.status === "pass" && link.finding.finalDomain === saved.condition.destination;
  await restoreExpectedResult(workspaceId, saved, at, stillMoved);
  await fenceLinkPage(workspaceId, siteId, page.id);
  return true;
}

export { removePage as deleteLinkPage };

export async function linkSiteStats(workspaceId: string, siteId: string) {
  const [pages, results] = await Promise.all([pagesForSite(workspaceId, siteId), resultsForSite(workspaceId, siteId)]);
  return {
    pages: pages.length,
    failedPages: pages.filter(page => page.failedAt).length,
    total: results.length,
    problems: results.filter(row => row.result.confirmed).length,
    working: results.filter(row => !row.page.failedAt && row.result.finding.status === "pass" && !row.result.confirmed && !row.result.candidate).length,
    unknown: results.filter(row => row.result.finding.status === "unknown").length,
    pending: results.some(row => row.result.candidate),
  };
}

export type LinkSiteStats = Awaited<ReturnType<typeof linkSiteStats>>;

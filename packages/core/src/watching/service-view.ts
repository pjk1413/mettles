import { dnsProvider } from "@mettles/checks/domain-check";
import { latestNameservers, latestReadings, openWorkspaceIssues, siteChanges, siteMonitorSettings, siteSummaries, watchSite, watchSiteCount } from "./repo-view";

export async function watchOverview(workspaceId: string) {
  const [sites, problems] = await Promise.all([siteSummaries(workspaceId), openWorkspaceIssues(workspaceId)]);
  return { sites, problems };
}

export async function watchSiteDetail(workspaceId: string, domain: string) {
  const site = await watchSite(workspaceId, domain);
  if (!site) return null;
  const [problems, readings, changes, settings, siteCount] = await Promise.all([
    openWorkspaceIssues(workspaceId, site.id), latestReadings(workspaceId, site.id, site.dkimChangedAt),
    siteChanges(workspaceId, site.id), siteMonitorSettings(workspaceId, site.id), watchSiteCount(workspaceId),
  ]);
  return { site, problems: problems.map(({ issue }) => issue), readings, changes, settings, siteCount };
}

export type SiteDetail = NonNullable<Awaited<ReturnType<typeof watchSiteDetail>>>;

export async function dnsProviderForSite(workspaceId: string, siteId: string) {
  return dnsProvider(await latestNameservers(workspaceId, siteId));
}

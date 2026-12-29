import { workspacePlan } from "../billing";
import { changeLinkDecision, deleteLinkPage, linkPageIdentity } from "../link-pages";
import { now } from "../providers";
import { inWorkspaceTransaction } from "../workspaces";
import { leaseDuration, minute } from "./config";
import { claimMonitors } from "./repo";
import { saveManualCheck } from "./repo-settings";
import { watchSite } from "./repo-view";
import { updateLinkSummary } from "./service-summary";
import { runMonitor } from "./service";

export async function checkWatchedLinkPage(workspaceId: string, domain: string, pageId: string, respectLimit = false) {
  const reserved = await inWorkspaceTransaction(workspaceId, async () => {
    const site = await watchSite(workspaceId, domain);
    const page = await linkPageIdentity(workspaceId, domain, pageId);
    if (!site || !page) return { state: "missing" as const };
    if (site.pausedAt || await workspacePlan(workspaceId) === "check") return { state: "paused" as const };
    const at = now();
    if (respectLimit && site.manualCheckAt && at.getTime() - site.manualCheckAt.getTime() < minute) return { state: "limited" as const };
    const [work] = await claimMonitors(at, new Date(at.getTime() + leaseDuration), 1, { workspaceId, monitorId: page.monitorId });
    if (!work) return { state: "busy" as const };
    if (respectLimit) await saveManualCheck(workspaceId, site.id, at);
    return { state: "claimed" as const, work };
  });
  if (reserved.state !== "claimed") return reserved.state;
  return await runMonitor(reserved.work) ? "checked" : "busy";
}

export function decideLink(workspaceId: string, domain: string, pageId: string, linkId: string, decision: "ignore" | "expected") {
  return inWorkspaceTransaction(workspaceId, async () => {
    const page = await linkPageIdentity(workspaceId, domain, pageId);
    if (!page) return "missing";
    if (!await changeLinkDecision(workspaceId, page.siteId, pageId, linkId, decision)) return "unavailable";
    await updateLinkSummary(workspaceId, page.siteId, now(), { disposition: decision === "expected" ? "expected" : "dismissed" });
    return "saved";
  });
}

export function stopWatchingLinkPage(workspaceId: string, domain: string, pageId: string) {
  return inWorkspaceTransaction(workspaceId, async () => {
    const page = await linkPageIdentity(workspaceId, domain, pageId);
    if (!page || !await deleteLinkPage(workspaceId, page.siteId, pageId)) return false;
    await updateLinkSummary(workspaceId, page.siteId, now(), { disposition: "dismissed" });
    return true;
  });
}

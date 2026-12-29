import { mailInput } from "@mettles/checks/mail";
import { workspacePlan } from "../billing";
import { now } from "../providers";
import { inWorkspaceTransaction } from "../workspaces";
import { leaseDuration, minute } from "./config";
import { claimMonitors, monitorForSite } from "./repo";
import { issueFor } from "./repo-history";
import { saveManualCheck, setSiteChecks, setSitePause, updateSelector } from "./repo-settings";
import { issueOnSite, watchSite } from "./repo-view";
import { confirmExpected } from "./service-expected";
import { runMonitor } from "./service";
import type { MonitorKind } from "./types";

export async function manualIssueCheck(workspaceId: string, domain: string, issueId: string) {
  const reserved = await inWorkspaceTransaction(workspaceId, async () => {
    const site = await watchSite(workspaceId, domain);
    if (!site) return { state: "missing" as const };
    const match = await issueOnSite(workspaceId, site.id, issueId);
    if (!match) return { state: "missing" as const };
    if (match.issue.closedAt) return { state: "closed" as const };
    if (site.pausedAt || await workspacePlan(workspaceId) === "check") return { state: "paused" as const };
    const at = now();
    if (site.manualCheckAt && at.getTime() - site.manualCheckAt.getTime() < minute) return { state: "limited" as const };
    const [work] = await claimMonitors(at, new Date(at.getTime() + leaseDuration), 1, { workspaceId, monitorId: match.monitorId });
    if (!work) return { state: "busy" as const };
    await saveManualCheck(workspaceId, site.id, at);
    return { state: "claimed" as const, work, signal: match.issue.signal };
  });
  if (reserved.state !== "claimed") return reserved.state;

  const result = await runMonitor(reserved.work);
  const issue = await issueFor(workspaceId, issueId);
  if (!issue) return "missing";
  if (issue.closedAt) return "closed";
  return result?.readings[reserved.signal] ? "still_here" : "unknown";
}

export async function markSiteIssueExpected(workspaceId: string, domain: string, issueId: string, undo = false) {
  const site = await watchSite(workspaceId, domain);
  if (!site || !await issueOnSite(workspaceId, site.id, issueId)) return "missing";
  return await confirmExpected(workspaceId, issueId, undo) ? "saved" : "unavailable";
}

export function changeSiteSettings(workspaceId: string, domain: string, choices: MonitorKind[], input: string) {
  return inWorkspaceTransaction(workspaceId, async () => {
    const site = await watchSite(workspaceId, domain);
    if (!site) return "missing";
    const selector = input.trim().toLowerCase() || null;
    if (!mailInput.safeParse({ domain, ...(selector ? { selector } : {}) }).success) return "selector";
    const at = now();
    await setSiteChecks(workspaceId, site.id, new Set(choices), at);
    if (site.dkimSelector !== selector) await updateSelector(workspaceId, site.id, selector, at);
    return "saved";
  });
}

export function pauseSite(workspaceId: string, domain: string, paused: boolean) {
  return inWorkspaceTransaction(workspaceId, async () => {
    const site = await watchSite(workspaceId, domain);
    if (!site) return false;
    if (Boolean(site.pausedAt) !== paused) await setSitePause(workspaceId, site.id, paused, now());
    return true;
  });
}

export async function siteIdForDomain(workspaceId: string, domain: string) {
  return (await watchSite(workspaceId, domain))?.id;
}

export async function checkSiteSecurity(workspaceId: string, domain: string) {
  const reservation = await inWorkspaceTransaction(workspaceId, async () => {
    const site = await watchSite(workspaceId, domain);
    if (!site) return { state: "missing" as const };
    if (site.pausedAt || await workspacePlan(workspaceId) === "check") return { state: "paused" as const };
    const at = now();
    if (site.manualCheckAt && at.getTime() - site.manualCheckAt.getTime() < minute) return { state: "limited" as const };
    const monitorId = await monitorForSite(workspaceId, site.id, "security");
    if (!monitorId) return { state: "busy" as const };
    const [work] = await claimMonitors(at, new Date(at.getTime() + leaseDuration), 1, { workspaceId, monitorId });
    if (!work) return { state: "busy" as const };
    await saveManualCheck(workspaceId, site.id, at);
    return { state: "claimed" as const, work };
  });
  if (reservation.state !== "claimed") return reservation.state;
  const result = await runMonitor(reservation.work);
  return result?.readings.security ? "checked" : "unknown";
}

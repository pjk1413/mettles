import { confirmedLinkProblems } from "../link-pages";
import { linkSummaryMonitor, lockMonitor } from "./repo";
import { latestLinkIncident, latestLinkNotice, newIssue, openIssueFor, updateIssue, workspaceTimeZone } from "./repo-history";
import { recordChange } from "./service-state";
import type { Reading } from "./types";

export async function updateLinkSummary(workspaceId: string, siteId: string, at: Date, context: {
  runId?: string; disposition?: "expected" | "dismissed";
} = {}) {
  const { runId, disposition } = context;
  const monitorId = await linkSummaryMonitor(workspaceId, siteId);
  if (!monitorId || !await lockMonitor(workspaceId, monitorId)) return;
  const { problems, checked, latest } = await confirmedLinkProblems(workspaceId, siteId);
  const existing = await openIssueFor(workspaceId, monitorId, "links");
  const after: Reading = { type: "links", problems, checked };
  if (!problems.length) {
    if (existing) {
      await updateIssue(workspaceId, existing.id, {
        closedAt: at, closedAs: disposition === "dismissed" ? null : disposition === "expected" ? "expected" : "fixed",
      });
      if (disposition === "expected") await recordChange(existing, "expected", at, after);
      else if (!disposition) {
        const latestFixed = await latestLinkNotice(workspaceId, existing.id, "fixed");
        const latestOpened = await latestLinkNotice(workspaceId, existing.id);
        if (latestFixed < latestOpened) await recordChange(existing, "fixed", at, after, undefined, runId);
      }
    }
    return;
  }
  const calendar = new Intl.DateTimeFormat("en-CA", { timeZone: await workspaceTimeZone(workspaceId), dateStyle: "short" });
  const today = calendar.format(at);
  if (!existing) {
    const prior = await latestLinkIncident(workspaceId, monitorId);
    if (prior && calendar.format(prior.noticedAt) === today) {
      await updateIssue(workspaceId, prior.issue.id, { after, closedAt: null, closedAs: null });
      return;
    }
    const issue = await newIssue({
      workspaceId, monitorId, signal: "links", urgency: "this_week", before: null, after, openedAt: at,
    });
    await recordChange(issue, "opened", at, after, undefined, runId);
    return;
  }
  await updateIssue(workspaceId, existing.id, { after });
  const lastNotice = await latestLinkNotice(workspaceId, existing.id);
  if (latest > lastNotice && calendar.format(lastNotice) !== today) {
    await recordChange(existing, "opened", at, after, undefined, runId);
  }
}

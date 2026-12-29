import { confirmedLinkProblems } from "../link-pages";
import type { ExpectedLink } from "../link-pages/types";
import { linkSummaryMonitor, lockMonitor } from "./repo";
import { issueFor, latestLinkIncident, latestLinkNotice, newIssue, openIssueFor, updateIssue, workspaceTimeZone } from "./repo-history";
import { discardEarlierLinkUndos } from "./repo-view";
import { recordChange } from "./service-state";
import type { Reading } from "./types";

export async function updateLinkSummary(workspaceId: string, siteId: string, at: Date, context: {
  runId?: string; disposition?: "expected" | "dismissed"; expectedLink?: ExpectedLink; undoneIssueId?: string;
} = {}) {
  const { runId, disposition } = context;
  const monitorId = await linkSummaryMonitor(workspaceId, siteId);
  if (!monitorId || !await lockMonitor(workspaceId, monitorId)) return;
  const { problems, checked, latest } = await confirmedLinkProblems(workspaceId, siteId);
  const existing = await openIssueFor(workspaceId, monitorId, "links");
  const after: Reading = { type: "links", problems, checked };
  if (context.expectedLink && existing) {
    await discardEarlierLinkUndos(workspaceId, monitorId, context.expectedLink.linkId);
    await recordChange(existing, "expected", at, { ...after, expectedLink: context.expectedLink });
  }
  if (context.undoneIssueId) {
    const reopened = existing ?? await issueFor(workspaceId, context.undoneIssueId);
    if (reopened && problems.length) {
      await updateIssue(workspaceId, reopened.id, { after, closedAt: null, closedAs: null });
      await recordChange(reopened, "undone", at, after);
    }
    return;
  }
  if (!problems.length) {
    if (existing) {
      await updateIssue(workspaceId, existing.id, {
        closedAt: at, closedAs: disposition === "dismissed" ? null : disposition === "expected" ? "expected" : "fixed",
      });
      if (!disposition) {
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

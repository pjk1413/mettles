import { now, transaction } from "../providers";
import { undoDuration } from "./config";
import { lockMonitor } from "./repo";
import { baselineFor, issueFor, openIssueFor, saveBaseline, updateIssue } from "./repo-history";
import { recordChange } from "./service-state";

export function confirmExpected(workspaceId: string, issueId: string, undo = false): Promise<boolean> {
  return transaction(async () => {
    const found = await issueFor(workspaceId, issueId);
    if (!found || found.signal === "links" || !await lockMonitor(workspaceId, found.monitorId)) return false;
    const issue = await issueFor(workspaceId, issueId);
    if (!issue) return false;
    const { monitorId, signal } = issue;
    const current = await baselineFor(workspaceId, monitorId, signal);
    const at = now();
    if (undo) {
      if (issue.closedAs !== "expected" || !issue.closedAt || at.getTime() - issue.closedAt.getTime() >= undoDuration ||
        current?.expectedIssueId !== issueId ||
        await openIssueFor(workspaceId, monitorId, signal)) return false;
      await saveBaseline({ ...current, value: issue.before, expectedIssueId: null, candidate: null, candidateAt: null });
      await updateIssue(workspaceId, issueId, { closedAt: null, closedAs: null });
      await recordChange(issue, "undone", at, issue.before);
    } else {
      if (issue.closedAt) return false;
      await saveBaseline({
        workspaceId, monitorId, signal, value: issue.after, firstSeen: current?.firstSeen ?? at,
        expectedIssueId: issueId, candidate: null, candidateAt: null,
      });
      await updateIssue(workspaceId, issueId, { closedAt: at, closedAs: "expected" });
      await recordChange(issue, "expected", at);
    }
    return true;
  });
}

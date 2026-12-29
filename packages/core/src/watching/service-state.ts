import { isDeepStrictEqual } from "node:util";
import { confirmationDelay } from "./config";
import type { ClaimedMonitor } from "./repo";
import {
  addChange, baselineFor, newIssue, openIssueFor, recordObservation, saveBaseline, updateIssue, type WatchIssue,
} from "./repo-history";
import { decide, equivalent } from "./service-rules";
import { securityBaseline, securityLosses } from "./service-security";
import type { ChangeKind, Milestone, Reading, Signal, Urgency } from "./types";

type ScheduledMonitor = ClaimedMonitor & { runId?: string };

export function recordChange(issue: WatchIssue, kind: ChangeKind, at: Date, after: Reading | null = issue.after, milestone?: Milestone, runId?: string) {
  return addChange({
    workspaceId: issue.workspaceId, monitorId: issue.monitorId, issueId: issue.id, kind,
    before: kind === "fixed" || kind === "undone" ? issue.after : issue.before, after,
    urgency: issue.urgency, occurredAt: at, milestone, runId,
  });
}

async function reportDifference(
  work: ScheduledMonitor, signal: Signal, baseline: Reading | null, value: Reading, urgency: Urgency, at: Date, milestone?: Milestone,
) {
  const { workspaceId, id: monitorId } = work;
  let issue = await openIssueFor(workspaceId, monitorId, signal);
  if (!issue) {
    issue = await newIssue({ workspaceId, monitorId, signal, before: baseline, after: value, urgency, openedAt: at, reminders: [] });
    if (!milestone) await recordChange(issue, "opened", at, value, undefined, work.runId);
  } else if (!equivalent(issue.after, value) || issue.urgency !== urgency ||
    (value.type === "security" && !equivalent(issue.before, baseline))) {
    const sameCertificate = issue.after.type === "certificate" && value.type === "certificate" &&
      issue.after.validFrom === value.validFrom && issue.after.validTo === value.validTo;
    const patch = {
      after: value, urgency, reminders: sameCertificate ? issue.reminders : [],
      ...(value.type === "security" ? { before: baseline } : {}),
    };
    await updateIssue(workspaceId, issue.id, patch);
    issue = { ...issue, ...patch };
  }
  if (milestone && !issue.reminders.includes(milestone)) {
    await updateIssue(workspaceId, issue.id, { reminders: [...issue.reminders, milestone] });
    await recordChange(issue, "reminder", at, value, milestone, work.runId);
  }
}

export async function recordReading(work: ScheduledMonitor, signal: Signal, value: Reading | null, at: Date): Promise<Date | null> {
  const { workspaceId, id: monitorId } = work;
  await recordObservation(workspaceId, monitorId, signal, value, at);
  const existing = await baselineFor(workspaceId, monitorId, signal);
  if (!value) {
    if (existing?.candidate) await saveBaseline({ ...existing, candidate: null, candidateAt: null });
    return null;
  }

  const state = existing ?? { workspaceId, monitorId, signal, value: null, firstSeen: at, candidate: null, candidateAt: null, expectedIssueId: null };
  if (state.value?.type === "security" && value.type === "security") {
    const updated = securityBaseline(state.value, value);
    if (!equivalent(state.value, updated)) {
      state.value = updated;
      state.expectedIssueId = null;
      await saveBaseline(state);
    }
  }
  const sameChange = (other: Reading | null, before = state.value) => value.type === "security"
    ? isDeepStrictEqual(securityLosses(before, other), securityLosses(state.value, value))
    : equivalent(other, value);
  const accepted = Boolean(state.expectedIssueId) && equivalent(state.value, value);
  const decision = accepted ? { keep: value } : decide(signal, value, state.value, at);
  if ("keep" in decision) {
    const changed = !equivalent(state.value, decision.keep);
    if (changed || state.candidate) {
      await saveBaseline({
        ...state, value: decision.keep, expectedIssueId: changed ? null : state.expectedIssueId,
        candidate: null, candidateAt: null,
      });
    }
    const open = await openIssueFor(workspaceId, monitorId, signal);
    if (changed && state.value?.type === "certificate" && value.type === "certificate" &&
      Date.parse(value.validTo) > Date.parse(state.value.validTo)) {
      await addChange({ workspaceId, monitorId, kind: "renewed", before: state.value, after: value, urgency: "this_week", occurredAt: at });
    }
    if (open) {
      await updateIssue(workspaceId, open.id, { closedAt: at, closedAs: "fixed" });
      await recordChange(open, "fixed", at, value, undefined, work.runId);
    }
    return null;
  }

  if (decision.immediate) {
    await reportDifference(work, signal, state.value, value, decision.urgency, at, decision.milestone);
    if (state.candidate) await saveBaseline({ ...state, candidate: null, candidateAt: null });
    return null;
  }

  const open = await openIssueFor(workspaceId, monitorId, signal);
  if (open && sameChange(open.after, open.before) && open.urgency === decision.urgency) {
    if (state.candidate) await saveBaseline({ ...state, candidate: null, candidateAt: null });
    return null;
  }
  if (!state.candidateAt || !sameChange(state.candidate)) {
    await saveBaseline({ ...state, candidate: value, candidateAt: at });
    return new Date(at.getTime() + confirmationDelay);
  }
  const confirmAt = new Date(state.candidateAt.getTime() + confirmationDelay);
  if (at < confirmAt) return confirmAt;

  await reportDifference(work, signal, state.value, value, decision.urgency, at);
  await saveBaseline({ ...state, candidate: null, candidateAt: null });
  return null;
}

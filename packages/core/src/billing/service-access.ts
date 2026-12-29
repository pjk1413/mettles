import { now } from "../providers";
import { inWorkspaceTransaction } from "../workspaces";
import { plans } from "./config";
import { countForms, countJobs, countLinkPages, countRecipients, countSites, subscriptionFor, type Subscription } from "./repo";
import type { PlanName, Usage, UsageItem } from "./types";

export function watching(subscription: Subscription | undefined, at = now()): boolean {
  if (!subscription) return false;
  const ends = subscription.status === "past_due" ? subscription.graceUntil
    : subscription.status === "active" || subscription.status === "canceling" || subscription.status === "canceled"
      ? subscription.paidThrough : null;
  return Boolean(ends && ends > at);
}

export async function workspacePlan(workspaceId: string): Promise<PlanName> {
  const subscription = await subscriptionFor(workspaceId);
  return subscription && watching(subscription) ? subscription.plan : "check";
}

// Each counter will be owned by the feature that adds the corresponding records.
export async function workspaceUsage(workspaceId: string): Promise<Usage> {
  return { sites: await countSites(workspaceId), pages: await countLinkPages(workspaceId), forms: await countForms(workspaceId), jobs: await countJobs(workspaceId), recipients: await countRecipients(workspaceId) };
}

export function soloOverages(usage: Usage) {
  const limits = plans.solo.limits;
  return (Object.keys(limits) as UsageItem[]).flatMap(item => {
    const remove = usage[item] - limits[item];
    return remove > 0 ? [{ item, remove }] : [];
  });
}

export class PlanLimitError extends Error {
  constructor(readonly item: UsageItem, readonly limit: number) {
    super("This workspace has reached its plan limit.");
  }
}

export function addWithinLimit<T>(
  workspaceId: string,
  item: UsageItem,
  count: (workspaceId: string) => Promise<number>,
  add: (workspaceId: string) => Promise<T>,
  quantity = 1,
): Promise<T> {
  if (!Number.isSafeInteger(quantity) || quantity < 1) throw new RangeError("Use a positive quantity.");
  return inWorkspaceTransaction(workspaceId, async () => {
    const plan = await workspacePlan(workspaceId);
    const limit = plans[plan].limits[item];
    if (await count(workspaceId) + quantity > limit) throw new PlanLimitError(item, limit);
    return add(workspaceId);
  });
}

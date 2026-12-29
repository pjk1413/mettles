import { and, count, eq } from "drizzle-orm";
import { users } from "../accounts/schema";
import { alertRecipients } from "../alerts/schema";
import { forms } from "../forms/schema";
import { jobs } from "../jobs/schema";
import { linkPages } from "../link-pages/schema";
import { db } from "../providers";
import { sites } from "../sites/schema";
import { workspaces } from "../workspaces/schema";
import { billingEvents, subscriptions } from "./schema";

export type Subscription = typeof subscriptions.$inferSelect;

export async function subscriptionFor(workspaceId: string) {
  const [row] = await db().select().from(subscriptions).where(eq(subscriptions.workspaceId, workspaceId));
  return row;
}

export async function saveCheckout(workspaceId: string, paymentCustomerId: string, checkoutId: string | null): Promise<void> {
  await db().update(workspaces).set({ paymentCustomerId, checkoutId }).where(eq(workspaces.id, workspaceId));
}

export async function saveSubscription(subscription: Subscription): Promise<void> {
  await db().insert(subscriptions).values(subscription).onConflictDoUpdate({
    target: subscriptions.workspaceId, set: subscription,
  });
}

export async function rememberEvent(id: string, receivedAt: Date): Promise<boolean> {
  const [row] = await db().insert(billingEvents).values({ id, receivedAt }).onConflictDoNothing().returning({ id: billingEvents.id });
  return Boolean(row);
}

export async function linkEvent(id: string, workspaceId: string): Promise<void> {
  await db().update(billingEvents).set({ workspaceId }).where(eq(billingEvents.id, id));
}

export async function billingOwner(workspaceId: string, customerId: string) {
  const [row] = await db().select({ email: users.email }).from(workspaces)
    .innerJoin(users, eq(users.id, workspaces.ownerId))
    .where(and(eq(workspaces.id, workspaceId), eq(workspaces.paymentCustomerId, customerId)));
  return row;
}

export async function hasWorkspace(workspaceId: string) {
  const [row] = await db().select({ id: workspaces.id }).from(workspaces).where(eq(workspaces.id, workspaceId));
  return Boolean(row);
}

export async function countSites(workspaceId: string): Promise<number> {
  const [row] = await db().select({ count: count() }).from(sites).where(eq(sites.workspaceId, workspaceId));
  return row!.count;
}

export async function countRecipients(workspaceId: string): Promise<number> {
  const [row] = await db().select({ count: count() }).from(alertRecipients).where(eq(alertRecipients.workspaceId, workspaceId));
  return row!.count;
}

export async function countLinkPages(workspaceId: string): Promise<number> {
  const [row] = await db().select({ count: count() }).from(linkPages).where(eq(linkPages.workspaceId, workspaceId));
  return row?.count ?? 0;
}

export async function countJobs(workspaceId: string): Promise<number> {
  const [row] = await db().select({ count: count() }).from(jobs).where(eq(jobs.workspaceId, workspaceId));
  return row?.count ?? 0;
}

export async function countForms(workspaceId: string): Promise<number> {
  const [row] = await db().select({ count: count() }).from(forms).where(eq(forms.workspaceId, workspaceId));
  return row?.count ?? 0;
}

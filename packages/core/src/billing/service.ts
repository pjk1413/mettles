import { z } from "zod";
import { deliverEmail } from "../outbox";
import { env, fakePaymentProvider, paymentProvider } from "../providers";
import { inWorkspaceTransaction } from "../workspaces";
import { plans } from "./config";
import { saveCheckout, subscriptionFor } from "./repo";
import { soloOverages, watching, workspaceUsage } from "./service-access";
import { applySubscription, processPaymentWebhook } from "./service-webhook";
import type { PaidPlan } from "./types";

type Viewer = { workspaceId: string; email: string };

export class PaidSignupClosed extends Error {
  constructor() { super("Paid signup is closed."); }
}

function requirePaidSignup(): void {
  if (env().PAID_SIGNUP !== "1") throw new PaidSignupClosed();
}

function webUrl(path: string): string {
  return new URL(path, env().WEB_URL).href;
}

export function startCheckout(viewer: Viewer, plan: PaidPlan): Promise<string> {
  requirePaidSignup();
  return inWorkspaceTransaction(viewer.workspaceId, async workspace => {
    const existing = await subscriptionFor(workspace.id);
    if (existing && (existing.status !== "canceled" || watching(existing))) return webUrl("/app/settings/billing");
    const provider = paymentProvider();
    const customerId = workspace.paymentCustomerId ?? await provider.customer(workspace.id, viewer.email);
    const checkout = await provider.checkout({
      workspaceId: workspace.id, customerId, plan, amountCents: plans[plan].monthlyDollars * 100,
      previousId: workspace.checkoutId, successUrl: webUrl("/plan/done"), cancelUrl: webUrl("/plan"),
    });
    await saveCheckout(workspace.id, customerId, checkout.id);
    return checkout.href;
  });
}

export async function billingView(workspaceId: string) {
  const [subscription, usage] = await Promise.all([subscriptionFor(workspaceId), workspaceUsage(workspaceId)]);
  return { subscription, watches: watching(subscription), usage, overages: soloOverages(usage) };
}

export async function paymentReceipts(customerId: string | null) {
  return customerId ? paymentProvider().receipts(customerId) : [];
}

export async function managePayment(customerId: string | null) {
  requirePaidSignup();
  return customerId ? paymentProvider().portal(customerId, webUrl("/app/settings/billing")) : null;
}

export async function changeSubscription(viewer: Viewer, operation: "cancel" | "solo", usage = workspaceUsage) {
  if (operation === "solo") requirePaidSignup();
  const result = await inWorkspaceTransaction(viewer.workspaceId, async workspace => {
    const subscription = await subscriptionFor(workspace.id);
    if (!subscription || subscription.status === "canceled") return { overages: [] };
    if (operation === "solo") {
      if (!watching(subscription)) return { overages: [] };
      const overages = soloOverages(await usage(workspace.id));
      if (overages.length) return { overages };
    }
    const provider = paymentProvider();
    if (operation === "cancel") await provider.cancel(subscription.providerId);
    else await provider.switchToSolo(subscription.providerId);
    const latest = await provider.subscription(subscription.providerId);
    const message = latest ? await applySubscription(workspace, latest, viewer.email) : undefined;
    return { overages: [], message };
  });
  if (result.message) await deliverEmail(result.message);
  return result.overages;
}

export async function localCheckout(workspaceId: string, id: string) {
  if (!z.uuid().safeParse(id).success) return;
  return fakePaymentProvider()?.findCheckout(id, workspaceId);
}

export async function completeLocalCheckout(workspaceId: string, id: string) {
  requirePaidSignup();
  const provider = fakePaymentProvider();
  if (!provider || !z.uuid().safeParse(id).success) return false;
  const payment = await inWorkspaceTransaction(workspaceId, async workspace => {
    const subscription = await subscriptionFor(workspaceId);
    if (workspace.checkoutId !== id && subscription?.providerId !== id) return null;
    return provider.completeCheckout(id, workspaceId);
  });
  if (!payment) return false;
  await processPaymentWebhook(payment.raw, payment.signature, provider);
  return true;
}

import { z } from "zod";
import { deliverEmail, paymentEmail, queueEmail } from "../outbox";
import { env, now, paymentProvider, transaction, type PaymentSnapshot } from "../providers";
import { inWorkspaceTransaction, type Workspace } from "../workspaces";
import { plans } from "./config";
import { billingOwner, hasWorkspace, linkEvent, rememberEvent, saveCheckout, saveSubscription, subscriptionFor } from "./repo";

const threeDays = 3 * 86_400_000;

// Called with the workspace locked so reads of provider state are applied in order.
export async function applySubscription(workspace: Workspace, data: PaymentSnapshot, email: string) {
  if (data.workspaceId !== workspace.id || data.customerId !== workspace.paymentCustomerId) return;
  const previous = await subscriptionFor(workspace.id);
  const same = previous?.providerId === data.id ? previous : undefined;
  if (previous && !same && previous.providerCreatedAt >= data.createdAt) return;

  const status = data.status === "active" && data.cancelAtPeriodEnd ? "canceling" : data.status;
  const failure = status === "past_due" && data.failure?.renewal ? data.failure : null;
  const paidThrough = data.paidThrough ?? same?.paidThrough ?? null;
  const graceUntil = failure
    ? same?.failureInvoiceId === failure.invoiceId && same.graceUntil ? same.graceUntil : new Date(failure.at.getTime() + threeDays)
    : null;
  await saveSubscription({
    workspaceId: workspace.id, providerId: data.id, providerCreatedAt: data.createdAt, plan: data.plan, status,
    periodEnd: data.periodEnd, cancelAtPeriodEnd: data.cancelAtPeriodEnd, paidThrough, graceUntil, failureInvoiceId: failure?.invoiceId ?? null,
    cardLast4: data.cardLast4 ?? same?.cardLast4 ?? null, paidCents: data.paidCents ?? same?.paidCents ?? null,
  });
  if (workspace.checkoutId && (data.status === "active" || data.status === "canceled" || data.status === "paused")) {
    await saveCheckout(workspace.id, data.customerId, null);
  }
  if (!failure || same?.failureInvoiceId === failure.invoiceId) return;
  const key = `payment-failed:${failure.invoiceId}`;
  const plan = plans[data.plan];
  const href = new URL("/app/settings/billing", env().WEB_URL).href;
  await queueEmail(key, "payment-failed", paymentEmail(email, href, plan.name, `$${plan.monthlyDollars.toFixed(2)}`, data.cardLast4), undefined, { workspaceId: workspace.id });
  return key;
}

export async function processPaymentWebhook(raw: string, signature: string, provider = paymentProvider()) {
  const event = provider.event(raw, signature);
  if (!event.subscriptionId) return;
  const subscriptionId = event.subscriptionId;
  const message = await transaction(async () => {
    if (!await rememberEvent(event.id, now())) return;
    const identity = await provider.subscription(subscriptionId);
    if (!identity || !z.uuid().safeParse(identity.workspaceId).success) return;
    if (!await hasWorkspace(identity.workspaceId)) return;
    return inWorkspaceTransaction(identity.workspaceId, async workspace => {
      const owner = await billingOwner(workspace.id, identity.customerId);
      if (!owner) return;
      const latest = await provider.subscription(subscriptionId);
      if (!latest) return;
      await linkEvent(event.id, workspace.id);
      return applySubscription(workspace, latest, owner.email);
    });
  });
  if (message) await deliverEmail(message);
}

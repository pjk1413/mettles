import type Stripe from "stripe";
import type { PaymentEvent, PaymentSnapshot, ProviderPlan } from "./payment-types";

export type StripePrices = Record<ProviderPlan, string>;

export function stripeId(value: string | { id: string } | null | undefined): string | undefined {
  return typeof value === "string" ? value : value?.id;
}

export function fromPrice(price: string | undefined, prices: StripePrices): ProviderPlan | undefined {
  if (price && price === prices.solo) return "solo";
  if (price && price === prices.agency) return "agency";
}

const fromUnix = (value: number | null | undefined) => value ? new Date(value * 1000) : null;

export function stripeSnapshot(subscription: Stripe.Subscription, prices: StripePrices): PaymentSnapshot | null {
  const item = subscription.items.data[0];
  const plan = fromPrice(item?.price.id, prices);
  const customerId = stripeId(subscription.customer);
  const workspaceId = subscription.metadata.workspace_id;
  if (!plan || !customerId || !workspaceId || subscription.items.data.length !== 1) {
    return null;
  }
  const invoice = typeof subscription.latest_invoice === "object" ? subscription.latest_invoice : null;
  const card = typeof subscription.default_payment_method === "object" ? subscription.default_payment_method?.card : undefined;
  const periodEnd = fromUnix(item?.current_period_end);
  const status = subscription.status === "active" ? "active"
    : subscription.status === "past_due" || subscription.status === "unpaid" ? "past_due"
      : subscription.status === "canceled" || subscription.status === "incomplete_expired" ? "canceled"
        : subscription.status === "incomplete" ? "pending" : "paused";
  const invoiceFailed = status === "past_due" && invoice?.attempted && invoice.status !== "paid";
  return {
    id: subscription.id,
    workspaceId,
    customerId,
    plan,
    createdAt: new Date(subscription.created * 1000),
    status,
    periodEnd,
    paidThrough: invoice?.status === "paid" ? fromUnix(invoice.lines.data[0]?.period.end) ?? periodEnd : null,
    cancelAtPeriodEnd: subscription.cancel_at_period_end,
    cardLast4: card?.last4 ?? null,
    paidCents: invoice?.status === "paid" ? invoice.amount_paid : null,
    failure: invoiceFailed ? {
      invoiceId: invoice.id,
      at: fromUnix(invoice.status_transitions.finalized_at ?? invoice.created)!,
      renewal: invoice.billing_reason === "subscription_cycle",
    } : null,
  };
}

export function stripeEvent(event: Stripe.Event): PaymentEvent {
  let subscriptionId: string | undefined;
  switch (event.type) {
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
    case "customer.subscription.paused":
    case "customer.subscription.resumed":
      subscriptionId = event.data.object.id;
      break;
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded":
    case "checkout.session.async_payment_failed":
      subscriptionId = stripeId(event.data.object.subscription);
      break;
    case "invoice.paid":
    case "invoice.payment_failed":
    case "invoice.payment_succeeded":
      subscriptionId = stripeId(event.data.object.parent?.subscription_details?.subscription);
      break;
  }
  return { id: event.id, subscriptionId: subscriptionId ?? null };
}

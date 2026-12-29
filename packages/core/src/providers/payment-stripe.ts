import Stripe from "stripe";
import { now } from "@mettles/base";
import { fromPrice, stripeId, stripeEvent, stripeSnapshot, type StripePrices } from "./payment-stripe-data";
import { InvalidPaymentSignature, type PaymentProvider } from "./payment-types";

export type StripePaymentSettings = {
  prices: StripePrices;
  webhookSecret: string;
  portalConfiguration: string;
};

export function stripePayments(stripe: Stripe, settings: StripePaymentSettings): PaymentProvider {
  const { prices } = settings;
  return {
    async customer(workspaceId, email) {
      const customer = await stripe.customers.create({
        email, metadata: { workspace_id: workspaceId },
      }, { idempotencyKey: `customer/${workspaceId}` });
      return customer.id;
    },

    async checkout(input) {
      if (input.previousId) {
        const previous = await stripe.checkout.sessions.retrieve(input.previousId);
        if (previous.status === "complete") return { id: previous.id, href: input.successUrl };
        if (previous.status === "open") {
          if (previous.metadata?.plan === input.plan && previous.url) return { id: previous.id, href: previous.url };
          await stripe.checkout.sessions.expire(previous.id);
        }
      }
      const session = await stripe.checkout.sessions.create({
        customer: input.customerId,
        mode: "subscription",
        allowed_payment_method_types: ["card"],
        line_items: [{ price: prices[input.plan], quantity: 1 }],
        client_reference_id: input.workspaceId,
        metadata: { plan: input.plan },
        subscription_data: { metadata: { workspace_id: input.workspaceId } },
        success_url: input.successUrl,
        cancel_url: input.cancelUrl,
      }, { idempotencyKey: `checkout/${input.workspaceId}/${input.plan}/${input.previousId ?? "first"}` });
      if (!session.url) throw new Error("Stripe did not supply a checkout address.");
      return { id: session.id, href: session.url };
    },

    async portal(customerId, returnUrl) {
      const configuration = await stripe.billingPortal.configurations.retrieve(settings.portalConfiguration);
      if (configuration.features.subscription_update.enabled || configuration.features.subscription_cancel.enabled) {
        throw new Error("Use a Stripe portal configuration for payment methods and receipts only.");
      }
      const session = await stripe.billingPortal.sessions.create({
        customer: customerId, return_url: returnUrl, configuration: settings.portalConfiguration,
      });
      return session.url;
    },

    async subscription(subscriptionId) {
      const subscription = await stripe.subscriptions.retrieve(subscriptionId, {
        expand: ["latest_invoice", "default_payment_method"],
      });
      return stripeSnapshot(subscription, prices);
    },

    async receipts(customerId) {
      const { data } = await stripe.invoices.list({ customer: customerId, status: "paid", limit: 20 });
      return data.flatMap(invoice => {
        const plan = fromPrice(stripeId(invoice.lines.data[0]?.pricing?.price_details?.price), prices);
        return invoice.hosted_invoice_url && plan ? [{
          date: new Date((invoice.status_transitions.paid_at ?? invoice.created) * 1000),
          plan,
          amountCents: invoice.amount_paid,
          href: invoice.hosted_invoice_url,
        }] : [];
      });
    },

    async cancel(subscriptionId) {
      await stripe.subscriptions.update(subscriptionId, { cancel_at_period_end: true });
    },

    async stopForDeletion(subscriptionId, checkoutId) {
      const ids = new Set(subscriptionId ? [subscriptionId] : []);
      if (checkoutId) {
        let session = await stripe.checkout.sessions.retrieve(checkoutId);
        if (session.status === "open") {
          try {
            session = await stripe.checkout.sessions.expire(checkoutId);
          } catch (error) {
            session = await stripe.checkout.sessions.retrieve(checkoutId);
            if (session.status === "open") throw error;
          }
        }
        const checkoutSubscription = stripeId(session.subscription);
        if (checkoutSubscription) ids.add(checkoutSubscription);
      }
      for (const id of ids) {
        try {
          await stripe.subscriptions.cancel(id, { invoice_now: false, prorate: false });
        } catch (error) {
          if (!(error instanceof Stripe.errors.StripeInvalidRequestError) || error.code !== "resource_missing") throw error;
        }
      }
    },

    async switchToSolo(subscriptionId) {
      const current = await stripe.subscriptions.retrieve(subscriptionId);
      const item = current.items.data[0];
      if (current.items.data.length !== 1 || !item || !fromPrice(item.price.id, prices)) {
        throw new Error("The Stripe subscription cannot be switched to Solo.");
      }
      await stripe.subscriptions.update(subscriptionId, {
        items: [{ id: item.id, price: prices.solo, quantity: 1 }], proration_behavior: "none",
      });
    },

    event(raw, signature) {
      try {
        return stripeEvent(stripe.webhooks.constructEvent(raw, signature, settings.webhookSecret, undefined, undefined, now().getTime()));
      } catch {
        throw new InvalidPaymentSignature();
      }
    },
  };
}

export function stripeClient(apiKey: string): Stripe {
  return new Stripe(apiKey, { maxNetworkRetries: 0, timeout: 8_000 });
}

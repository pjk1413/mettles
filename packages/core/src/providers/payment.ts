import { env } from "./env";
import { fakePayments } from "./payment-fake";
import { stripeClient, stripePayments } from "./payment-stripe";

export function paymentProvider() {
  const settings = env();
  if (settings.FAKE_SERVICES === "1") return fakePayments;
  const key = settings.STRIPE_SECRET_KEY;
  const webhookSecret = settings.STRIPE_WEBHOOK_SECRET;
  const solo = settings.STRIPE_SOLO_PRICE;
  const agency = settings.STRIPE_AGENCY_PRICE;
  const portalConfiguration = settings.STRIPE_PORTAL_CONFIGURATION;
  if (!key || !webhookSecret || !solo || !agency || solo === agency || !portalConfiguration) {
    throw new Error("Stripe payment settings are required.");
  }
  return stripePayments(stripeClient(key), { prices: { solo, agency }, webhookSecret, portalConfiguration });
}

export function fakePaymentProvider() {
  return env().FAKE_SERVICES === "1" ? fakePayments : null;
}

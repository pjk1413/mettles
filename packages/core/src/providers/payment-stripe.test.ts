import { once } from "node:events";
import { createServer } from "node:http";
import Stripe from "stripe";
import { afterEach, expect, it } from "vitest";
import { resetClock, setClock } from "@mettles/base";
import { stripePayments } from "./payment-stripe";
import { InvalidPaymentSignature } from "./payment-types";

const workspaceId = "b2e142ca-ea35-4ee5-80d9-844b297bb00b";
const webhookSecret = "fixture-webhook-secret";
const checkout = {
  workspaceId, customerId: "cus_fixture", plan: "agency" as const, amountCents: 4900, previousId: null,
  successUrl: "http://localhost:4410/plan/done", cancelUrl: "http://localhost:4410/plan",
};
const price = "price_agency_fixture";
const invoice = {
  id: "in_fixture", status: "paid", amount_paid: 4900, created: 1893456000, hosted_invoice_url: "https://invoice.stripe.com/i/fixture",
  status_transitions: { paid_at: 1893456000 },
  lines: { data: [{ period: { end: 1896134400 }, pricing: { price_details: { price } } }] },
};
const snapshot = {
  id: "sub_fixture", created: 1893456000, status: "active", metadata: { workspace_id: workspaceId },
  items: { data: [{ id: "si_fixture", price: { id: price }, current_period_end: 1896134400 }] },
  customer: "cus_fixture", latest_invoice: invoice, default_payment_method: { card: { last4: "4242" } }, cancel_at_period_end: false,
};

afterEach(() => resetClock());

it("uses Stripe Checkout, the safe Customer Portal, invoices and subscription updates through a stub API", async () => {
  const requests: { path: string; method?: string; fields: URLSearchParams; key?: string }[] = [];
  let allowPortalUpdates = false;
  const server = createServer(async (req, res) => {
    let content = "";
    for await (const chunk of req) content += chunk;
    const path = new URL(req.url!, "http://localhost").pathname;
    requests.push({ path, method: req.method, fields: new URLSearchParams(content), key: req.headers["idempotency-key"] as string });
    res.setHeader("content-type", "application/json");
    if (path === "/v1/customers") res.end(JSON.stringify({ id: "cus_fixture" }));
    else if (path === "/v1/checkout/sessions") res.end(JSON.stringify({ id: "cs_fixture", url: "https://checkout.stripe.com/fixture" }));
    else if (path === "/v1/checkout/sessions/cs_fixture") {
      res.end(JSON.stringify({ id: "cs_fixture", url: "https://checkout.stripe.com/fixture", status: "open", metadata: { plan: "agency" } }));
    } else if (path === "/v1/billing_portal/configurations/bpc_fixture") {
      res.end(JSON.stringify({ features: { subscription_update: { enabled: allowPortalUpdates }, subscription_cancel: { enabled: false } } }));
    } else if (path === "/v1/billing_portal/sessions") res.end(JSON.stringify({ url: "https://billing.stripe.com/fixture" }));
    else if (path === "/v1/subscriptions/sub_fixture") res.end(JSON.stringify(snapshot));
    else if (path === "/v1/invoices") res.end(JSON.stringify({ data: [invoice], has_more: false }));
    else { res.statusCode = 404; res.end(JSON.stringify({ error: { message: "unexpected stub request" } })); }
  });
  server.listen(4417, "127.0.0.1");
  await once(server, "listening");
  try {
    const stripe = new Stripe("sk_test_fixture", { host: "127.0.0.1", port: 4417, protocol: "http", maxNetworkRetries: 0 });
    const provider = stripePayments(stripe, { prices: { solo: "price_solo_fixture", agency: price }, webhookSecret, portalConfiguration: "bpc_fixture" });
    expect(await provider.customer(workspaceId, "fixture@example.test")).toBe(checkout.customerId);
    const started = await provider.checkout(checkout);
    expect(started).toEqual({ id: "cs_fixture", href: "https://checkout.stripe.com/fixture" });
    expect(await provider.checkout({ ...checkout, previousId: started.id })).toEqual(started);
    expect(await provider.portal(checkout.customerId, checkout.successUrl)).toBe("https://billing.stripe.com/fixture");
    allowPortalUpdates = true;
    await expect(provider.portal(checkout.customerId, checkout.successUrl)).rejects.toThrow("payment methods and receipts only");
    expect(await provider.subscription(snapshot.id)).toMatchObject({
      workspaceId, customerId: checkout.customerId, plan: "agency", status: "active", cardLast4: "4242",
      paidThrough: new Date(1896134400000), paidCents: 4900,
    });
    expect(await provider.receipts(checkout.customerId)).toEqual([
      { date: new Date(1893456000000), plan: "agency", amountCents: 4900, href: invoice.hosted_invoice_url },
    ]);
    await provider.cancel(snapshot.id);
    await provider.switchToSolo(snapshot.id);

    expect(requests[0]?.fields.get("metadata[workspace_id]")).toBe(workspaceId);
    expect(requests[0]?.key).toBe(`customer/${workspaceId}`);
    expect(requests[1]?.fields.get("line_items[0][price]")).toBe(price);
    expect(requests[1]?.fields.get("subscription_data[metadata][workspace_id]")).toBe(workspaceId);
    expect(requests[1]?.fields.get("allowed_payment_method_types[0]")).toBe("card");
    expect(requests.filter(req => req.path === "/v1/checkout/sessions" && req.method === "POST")).toHaveLength(1);
    const portal = requests.filter(req => req.path === "/v1/billing_portal/sessions");
    expect(portal).toHaveLength(1);
    expect(portal[0]?.fields.get("configuration")).toBe("bpc_fixture");
    const changes = requests.filter(req => req.path === "/v1/subscriptions/sub_fixture" && req.method === "POST");
    expect(changes).toHaveLength(2);
    expect(changes[0]?.fields.get("cancel_at_period_end")).toBe("true");
    expect(changes[1]?.fields.get("items[0][price]")).toBe("price_solo_fixture");
    expect(changes[1]?.fields.get("proration_behavior")).toBe("none");
  } finally {
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});

it("verifies the unchanged body and understands signed payment and subscription events", () => {
  const timestamp = 1893456000;
  setClock(() => new Date(timestamp * 1000));
  const stripe = new Stripe("sk_test_fixture", { host: "127.0.0.1", port: 4417, protocol: "http" });
  const provider = stripePayments(stripe, { prices: { solo: "price_solo_fixture", agency: price }, webhookSecret, portalConfiguration: "bpc_fixture" });
  const payload = JSON.stringify({
    id: "evt_fixture", type: "invoice.payment_failed",
    data: { object: { parent: { subscription_details: { subscription: "sub_fixture" } } } },
  }, null, 2);
  const signature = stripe.webhooks.generateTestHeaderString({ payload, secret: webhookSecret, timestamp });
  expect(provider.event(payload, signature)).toEqual({ id: "evt_fixture", subscriptionId: "sub_fixture" });
  expect(() => provider.event(payload.trimEnd() + "\n", signature)).toThrow(InvalidPaymentSignature);
  expect(() => provider.event(payload, "invalid")).toThrow(InvalidPaymentSignature);
  setClock(() => new Date((timestamp + 301) * 1000));
  expect(() => provider.event(payload, signature)).toThrow(InvalidPaymentSignature);
});

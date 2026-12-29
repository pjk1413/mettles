import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import Stripe from "stripe";
import { afterEach, expect, it, vi } from "vitest";
import { users } from "../accounts/schema";
import { db, env, InvalidPaymentSignature, now, resetClock, setClock, type PaymentSnapshot } from "../providers";
import * as mail from "../providers/mail";
import * as payments from "../providers/payment";
import { stripePayments } from "../providers/payment-stripe";
import { ensureWorkspace } from "../workspaces";
import { addWithinLimit, billingView, changeSubscription, completeLocalCheckout, managePayment, PaidSignupClosed, plans, startCheckout, workspacePlan } from "./index";
import { saveCheckout } from "./repo";
import { billingEvents } from "./schema";
import { processPaymentWebhook } from "./service-webhook";

vi.mock("../providers/env", async original => {
  const actual = await original<typeof import("../providers/env")>();
  return { ...actual, env: vi.fn(() => ({ ...actual.env(), PAID_SIGNUP: "1" as const })) };
});

const paidAt = Date.parse("2030-01-03T00:00:00Z");
const day = 86_400_000;
const secret = "fixture-only-signing-secret";
const stripe = new Stripe("sk_test_fixture", { host: "127.0.0.1", port: 4417, protocol: "http" });
const signed = stripePayments(stripe, {
  prices: { agency: "price_agency_fixture", solo: "price_solo_fixture" }, webhookSecret: secret, portalConfiguration: "bpc_fixture",
});

function setTime(at: number) {
  setClock(() => new Date(at));
}

async function fixture(plan: PaymentSnapshot["plan"] = "agency") {
  const email = `${randomUUID()}@example.test`;
  const [account] = await db().insert(users).values({ authId: randomUUID(), email }).returning({ id: users.id });
  const workspace = await ensureWorkspace(account!.id);
  const customerId = `cus_${workspace.id}`;
  await saveCheckout(workspace.id, customerId, null);
  const snapshot: PaymentSnapshot = {
    id: `sub_${workspace.id}`, workspaceId: workspace.id, customerId, plan,
    status: "active", createdAt: new Date(paidAt), periodEnd: new Date(paidAt + 31 * day),
    paidThrough: new Date(paidAt + 31 * day), cancelAtPeriodEnd: false, cardLast4: "4242", paidCents: 4900, failure: null,
  };
  const provider = { ...signed, subscription: vi.fn(async () => snapshot) };
  return { workspace, account, viewer: { workspaceId: workspace.id, email }, snapshot, provider };
}

function webhook(id: string, subscriptionId: string, type = "customer.subscription.updated") {
  const object = type.startsWith("invoice.")
    ? { parent: { subscription_details: { subscription: subscriptionId } } }
    : { id: subscriptionId };
  return JSON.stringify({ id, type, data: { object } });
}

async function receive(context: Awaited<ReturnType<typeof fixture>>, id: string = randomUUID(), type?: string) {
  const raw = webhook(id, context.snapshot.id, type);
  const signature = stripe.webhooks.generateTestHeaderString({ payload: raw, secret, timestamp: Math.floor(now().getTime() / 1000) });
  await processPaymentWebhook(raw, signature, context.provider);
}

afterEach(() => { resetClock(); vi.restoreAllMocks(); vi.mocked(env).mockClear(); });

it("creates one workspace per user even on concurrent requests", async () => {
  const { account, workspace } = await fixture();
  const rows = await Promise.all(Array.from({ length: 20 }, () => ensureWorkspace(account!.id)));
  expect(new Set(rows.map(row => row.id))).toEqual(new Set([workspace.id]));
});

function permutations<T>(values: T[]): T[][] {
  if (!values.length) return [[]];
  return values.flatMap((value, index) => permutations(values.filter((_, other) => other !== index)).map(rest => [value, ...rest]));
}

it("uses provider state in every event order and records each event only once", async () => {
  setTime(paidAt);
  const types = ["customer.subscription.created", "invoice.paid", "invoice.payment_failed", "customer.subscription.deleted"];
  for (const order of permutations(types)) {
    const context = await fixture();
    context.snapshot.status = "canceled";
    context.snapshot.paidThrough = new Date(paidAt - 1);
    for (const type of order) {
      const id = `${context.workspace.id}/${type}`;
      await receive(context, id, type);
      expect(await workspacePlan(context.workspace.id)).toBe("check");
      expect((await billingView(context.workspace.id)).subscription?.status).toBe("canceled");
      const reads = context.provider.subscription.mock.calls.length;
      await receive(context, id, type);
      expect(context.provider.subscription).toHaveBeenCalledTimes(reads);
    }
    const stored = await db().select().from(billingEvents).where(eq(billingEvents.workspaceId, context.workspace.id));
    expect(stored).toHaveLength(types.length);
  }
});

it("rejects an invalid signature before storing the event or contacting Stripe", async () => {
  const context = await fixture();
  const id = randomUUID();
  const raw = webhook(id, context.snapshot.id);
  await expect(processPaymentWebhook(raw, "bad", context.provider)).rejects.toBeInstanceOf(InvalidPaymentSignature);
  expect(context.provider.subscription).not.toHaveBeenCalled();
  expect(await db().select().from(billingEvents).where(eq(billingEvents.id, id))).toEqual([]);
  expect(await workspacePlan(context.workspace.id)).toBe("check");
});

it("keeps watching for three days, emails once, resumes on payment and honors the paid cancellation period", async () => {
  const sent = vi.fn<mail.MailProvider["send"]>(async () => {});
  vi.spyOn(mail, "mailProvider").mockReturnValue({ send: sent });
  const context = await fixture();
  const { snapshot, workspace, viewer } = context;
  const failureAt = paidAt + 31 * day;
  setTime(paidAt);
  await receive(context);
  expect(await workspacePlan(workspace.id)).toBe("agency");
  setTime(failureAt);
  snapshot.status = "past_due";
  snapshot.paidThrough = null;
  snapshot.failure = { invoiceId: `invoice_${workspace.id}`, renewal: true, at: new Date(failureAt) };
  await receive(context, "failed-a", "invoice.payment_failed");
  await receive(context, "failed-a", "invoice.payment_failed");
  await receive(context, "failed-b", "invoice.payment_failed");
  expect(sent).toHaveBeenCalledTimes(1);
  expect(sent.mock.calls[0]?.[1]).toMatchObject({
    to: viewer.email, subject: "Your payment didn't go through",
    text: expect.stringContaining("Watching continues for 3 more days"),
    html: expect.stringContaining("ending in 4242"),
  });
  setTime(failureAt + 3 * day - 1);
  expect(await workspacePlan(workspace.id)).toBe("agency");
  setTime(failureAt + 3 * day);
  expect(await workspacePlan(workspace.id)).toBe("check");
  snapshot.status = "active";
  snapshot.failure = null;
  snapshot.paidThrough = snapshot.periodEnd = new Date(failureAt + 29 * day);
  await receive(context, "paid-a", "invoice.paid");
  expect(await workspacePlan(workspace.id)).toBe("agency");
  snapshot.cancelAtPeriodEnd = true;
  await receive(context, "canceling");
  expect((await billingView(workspace.id)).subscription?.status).toBe("canceling");
  setTime(snapshot.paidThrough.getTime() - 1);
  expect(await workspacePlan(workspace.id)).toBe("agency");
  setTime(snapshot.paidThrough.getTime());
  snapshot.status = "canceled";
  await receive(context, "canceled", "customer.subscription.deleted");
  expect(await workspacePlan(workspace.id)).toBe("check");
  expect(sent).toHaveBeenCalledTimes(1);
});

it("serializes 20 additions against the last Solo site slot in the database", async () => {
  setTime(paidAt);
  const context = await fixture("solo");
  const workspaceId = context.workspace.id;
  await receive(context);
  await db().execute(sql`create table f10_limit_fixture (workspace_id uuid not null); alter table f10_limit_fixture enable row level security`);
  try {
    const count = async (id: string) => Number((await db().execute(sql`select count(*) from f10_limit_fixture where workspace_id = ${id}`))[0]?.count);
    const add = (id: string) => db().execute(sql`insert into f10_limit_fixture values (${id})`);
    for (let i = 1; i < plans.solo.limits.sites; i++) await add(workspaceId);
    const attempts = await Promise.allSettled(Array.from({ length: 20 }, () => addWithinLimit(workspaceId, "sites", count, add)));
    expect(attempts.filter(attempt => attempt.status === "fulfilled")).toHaveLength(1);
    const rejected = attempts.filter(attempt => attempt.status === "rejected");
    expect(rejected).toHaveLength(19);
    expect(rejected.every(attempt => attempt.reason.item === "sites")).toBe(true);
    expect(await count(workspaceId)).toBe(plans.solo.limits.sites);
  } finally {
    await db().execute(sql`drop table f10_limit_fixture`);
  }
});

it("refuses a Solo change with exact overages and makes no provider call", async () => {
  setTime(paidAt);
  const context = await fixture();
  await receive(context);
  const access = vi.spyOn(payments, "paymentProvider");
  const result = await changeSubscription(context.viewer, "solo", async () => ({ sites: 42, pages: 4, forms: 3, jobs: 3, recipients: 2 }));
  expect(result).toEqual([{ item: "sites", remove: 37 }, { item: "forms", remove: 1 }]);
  expect(access).not.toHaveBeenCalled();
  expect(await workspacePlan(context.workspace.id)).toBe("agency");
});

it("refuses checkout, portal, downgrade and fake payment completion while paid signup is closed", async () => {
  const context = await fixture();
  const settings = env();
  vi.mocked(env).mockReturnValueOnce({ ...settings, PAID_SIGNUP: "0" });
  expect(() => startCheckout(context.viewer, "solo")).toThrow(PaidSignupClosed);
  for (const action of [
    () => managePayment(context.snapshot.customerId),
    () => changeSubscription(context.viewer, "solo"),
    () => completeLocalCheckout(context.workspace.id, randomUUID()),
  ]) {
    vi.mocked(env).mockReturnValueOnce({ ...settings, PAID_SIGNUP: "0" });
    await expect(action()).rejects.toBeInstanceOf(PaidSignupClosed);
  }
  expect(await workspacePlan(context.workspace.id)).toBe("check");
});

it("will not open a second checkout while an active subscription awaits its renewal event", async () => {
  setTime(paidAt);
  const context = await fixture();
  await receive(context);
  setTime(context.snapshot.paidThrough!.getTime());
  expect(await workspacePlan(context.workspace.id)).toBe("check");
  const access = vi.spyOn(payments, "paymentProvider");
  expect(await startCheckout(context.viewer, "solo")).toMatch(/\/app\/settings\/billing$/u);
  expect(access).not.toHaveBeenCalled();
});

it("allows a new checkout after a terminal unpaid subscription", async () => {
  setTime(paidAt);
  const context = await fixture();
  context.snapshot.status = "canceled";
  context.snapshot.paidThrough = null;
  context.snapshot.paidCents = null;
  await receive(context);
  expect(await startCheckout(context.viewer, "solo")).toMatch(/\/plan\/fake\//u);
  expect(await workspacePlan(context.workspace.id)).toBe("check");
});

import { now } from "@mettles/base";
import { and, desc, eq, inArray } from "drizzle-orm";
import Stripe from "stripe";
import { z } from "zod";
import { db } from "./db";
import { env } from "./env";
import { stripeEvent } from "./payment-stripe-data";
import { InvalidPaymentSignature, type PaymentProvider } from "./payment-types";
import { fakeCheckouts } from "./schema";

function signatureSecret(): string {
  return env().TASKS_TOKEN;
}

async function checkoutById(id: string, workspaceId?: string) {
  const [row] = await db().select().from(fakeCheckouts).where(and(
    eq(fakeCheckouts.id, id), workspaceId === undefined ? undefined : eq(fakeCheckouts.workspaceId, workspaceId),
  ));
  return row;
}

function fakeUrl(path: string): string {
  return new URL(path, env().WEB_URL).href;
}

function nextMonth(date: Date): Date {
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  const lastDay = new Date(Date.UTC(year, month + 2, 0)).getUTCDate();
  const result = new Date(date);
  result.setUTCMonth(month + 1, Math.min(lastDay, date.getUTCDate()));
  return result;
}

async function findCheckout(id: string, workspaceId: string) {
  const checkout = await checkoutById(id, workspaceId);
  return checkout?.state === "expired" ? undefined : checkout;
}

async function completeCheckout(id: string, workspaceId: string) {
  const paidAt = now();
  await db().update(fakeCheckouts).set({
    state: "paid", paidAt, periodEnd: nextMonth(paidAt),
  }).where(and(eq(fakeCheckouts.id, id), eq(fakeCheckouts.workspaceId, workspaceId), eq(fakeCheckouts.state, "open")));
  const checkout = await findCheckout(id, workspaceId);
  if (checkout?.state !== "paid") return null;
  const raw = JSON.stringify({
    id: `fake-paid-${id}`, type: "checkout.session.completed", data: { object: { subscription: id } },
  });
  const signature = Stripe.webhooks.generateTestHeaderString({
    payload: raw, secret: signatureSecret(), timestamp: Math.floor(now().getTime() / 1000),
  });
  return { raw, signature };
}

async function deleteWorkspace(workspaceId: string) {
  await db().delete(fakeCheckouts).where(eq(fakeCheckouts.workspaceId, workspaceId));
}

function exportCheckouts(workspaceId: string) {
  const { plan, amountCents, state, createdAt, paidAt, periodEnd, cancelAtPeriodEnd, switchedToSolo } = fakeCheckouts;
  return db().select({ plan, amountCents, state, createdAt, paidAt, periodEnd, cancelAtPeriodEnd, switchedToSolo })
    .from(fakeCheckouts).where(eq(fakeCheckouts.workspaceId, workspaceId));
}

export const fakePayments = {
  async customer(workspaceId) {
    return `fake-customer-${workspaceId}`;
  },

  async checkout(input) {
    if (input.previousId) {
      const previous = await checkoutById(input.previousId, input.workspaceId);
      if (previous?.state === "paid") return { id: previous.id, href: input.successUrl };
      if (previous?.state === "open") {
        if (previous.plan === input.plan) return { id: previous.id, href: fakeUrl(`/plan/fake/${previous.id}`) };
        await db().update(fakeCheckouts).set({ state: "expired" }).where(eq(fakeCheckouts.id, previous.id));
      }
    }
    const [row] = await db().insert(fakeCheckouts).values({
      workspaceId: input.workspaceId, customerId: input.customerId, plan: input.plan,
      amountCents: input.amountCents, createdAt: now(), state: "open",
    }).returning({ id: fakeCheckouts.id });
    return { id: row!.id, href: fakeUrl(`/plan/fake/${row!.id}`) };
  },

  async subscription(id) {
    const row = await checkoutById(id);
    if (!row || row.state === "expired") return null;
    const paid = row.state === "paid";
    return {
      id, workspaceId: row.workspaceId, customerId: row.customerId, createdAt: row.createdAt,
      plan: row.switchedToSolo ? "solo" : row.plan, status: paid ? "active" : "pending",
      periodEnd: row.periodEnd, paidThrough: row.periodEnd, cancelAtPeriodEnd: row.cancelAtPeriodEnd,
      cardLast4: paid ? "4242" : null, paidCents: paid ? row.amountCents : null, failure: null,
    };
  },

  async portal(_customerId, returnUrl) {
    return returnUrl;
  },

  async receipts(customerId) {
    const rows = await db().select().from(fakeCheckouts).where(and(
      eq(fakeCheckouts.customerId, customerId), eq(fakeCheckouts.state, "paid"),
    )).orderBy(desc(fakeCheckouts.paidAt)).limit(20);
    return rows.map(row => ({
      date: row.paidAt!, plan: row.plan, amountCents: row.amountCents, href: fakeUrl(`/plan/fake/receipt/${row.id}`),
    }));
  },

  async cancel(id) {
    await db().update(fakeCheckouts).set({ cancelAtPeriodEnd: true }).where(eq(fakeCheckouts.id, id));
  },

  async stopForDeletion(subscriptionId, checkoutId) {
    const ids = [...new Set([subscriptionId, checkoutId].filter((id): id is string => id !== null))];
    if (ids.some(id => !z.uuid().safeParse(id).success)) throw new Error("The fake payment could not be canceled.");
    if (ids.length) await db().update(fakeCheckouts).set({ state: "expired" }).where(inArray(fakeCheckouts.id, ids));
  },

  async switchToSolo(id) {
    await db().update(fakeCheckouts).set({ switchedToSolo: true }).where(eq(fakeCheckouts.id, id));
  },

  event(raw, signature) {
    try {
      return stripeEvent(Stripe.webhooks.constructEvent(raw, signature, signatureSecret(), undefined, undefined, now().getTime()));
    } catch {
      throw new InvalidPaymentSignature();
    }
  },

  findCheckout,
  completeCheckout,
  deleteWorkspace,
  exportCheckouts,
} satisfies PaymentProvider & {
  findCheckout: typeof findCheckout; completeCheckout: typeof completeCheckout;
  deleteWorkspace: typeof deleteWorkspace; exportCheckouts: typeof exportCheckouts;
};

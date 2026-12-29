export type ProviderPlan = "solo" | "agency";

export type CheckoutRequest = {
  workspaceId: string;
  customerId: string;
  plan: ProviderPlan;
  amountCents: number;
  previousId: string | null;
  successUrl: string;
  cancelUrl: string;
};

export type PaymentSnapshot = {
  id: string;
  workspaceId: string;
  customerId: string;
  plan: ProviderPlan;
  createdAt: Date;
  status: "active" | "past_due" | "canceled" | "pending" | "paused";
  periodEnd: Date | null;
  paidThrough: Date | null;
  cancelAtPeriodEnd: boolean;
  cardLast4: string | null;
  paidCents: number | null;
  failure: { invoiceId: string; at: Date; renewal: boolean } | null;
};

export type PaymentEvent = { id: string; subscriptionId: string | null };
export type PaymentReceipt = { date: Date; plan: ProviderPlan; amountCents: number; href: string };

export interface PaymentProvider {
  customer(workspaceId: string, email: string): Promise<string>;
  checkout(input: CheckoutRequest): Promise<{ id: string; href: string }>;
  portal(customerId: string, returnUrl: string): Promise<string>;
  subscription(subscriptionId: string): Promise<PaymentSnapshot | null>;
  receipts(customerId: string): Promise<PaymentReceipt[]>;
  cancel(subscriptionId: string): Promise<void>;
  stopForDeletion(subscriptionId: string | null, checkoutId: string | null): Promise<void>;
  switchToSolo(subscriptionId: string): Promise<void>;
  event(raw: string, signature: string): PaymentEvent;
}

export class InvalidPaymentSignature extends Error {
  constructor() { super("The payment signature is invalid."); }
}

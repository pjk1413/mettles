"use server";

import { PaidSignupClosed, changeSubscription, managePayment } from "@mettles/core/billing";
import { notFound, redirect } from "next/navigation";
import { reportError } from "../../../../instrumentation-node";
import { accountRequest } from "../../../auth-session";
import { billingViewer } from "../../../billing-viewer";

const billing = "/app/settings/billing";

export async function openPaymentPortal() {
  if (!await accountRequest()) notFound();
  const { workspace } = await billingViewer(billing);
  let href;
  try {
    href = await managePayment(workspace.paymentCustomerId);
  } catch (error) {
    if (error instanceof PaidSignupClosed) redirect("/notify");
    reportError(error, "POST");
    redirect(`${billing}?error=payment`);
  }
  redirect(href ?? billing);
}

export async function changePlan(operation: "cancel" | "solo") {
  if (!await accountRequest() || (operation !== "cancel" && operation !== "solo")) notFound();
  const account = await billingViewer(billing);
  let overages;
  try {
    overages = await changeSubscription(account, operation);
  } catch (error) {
    if (error instanceof PaidSignupClosed) redirect("/notify");
    reportError(error, "POST");
    redirect(`${billing}?error=payment`);
  }
  redirect(overages.length ? `${billing}#solo` : billing);
}

"use server";

import { completeLocalCheckout, paidPlanInput, startCheckout } from "@mettles/core/billing";
import { env } from "@mettles/core/providers";
import { notFound, redirect } from "next/navigation";
import { reportError } from "../../instrumentation-node";
import { accountRequest } from "../auth-session";
import { billingViewer } from "../billing-viewer";

export async function choosePlan(data: FormData) {
  if (!await accountRequest()) notFound();
  if (env().PAID_SIGNUP !== "1") redirect("/notify");
  const account = await billingViewer("/plan");
  const plan = paidPlanInput.safeParse(data.get("plan"));
  if (!plan.success) redirect("/plan?error=plan");

  let href;
  try {
    href = await startCheckout(account, plan.data);
  } catch (error) {
    reportError(error, "POST");
    redirect("/plan?error=checkout");
  }
  redirect(href);
}

export async function payLocally(id: string) {
  if (!await accountRequest()) notFound();
  if (env().PAID_SIGNUP !== "1") redirect("/notify");
  const { workspaceId } = await billingViewer("/plan");
  if (!await completeLocalCheckout(workspaceId, id)) notFound();
  redirect("/plan/done");
}

import { billingView, plans } from "@mettles/core/billing";
import { ButtonLink, Panel } from "@mettles/ui";
import { WorkspaceFrame } from "../../workspace-frame";
import { billingViewer, paymentAmount, paymentDate } from "../../billing-viewer";
import { RefreshPayment } from "./refresh";

export const metadata = { title: "Payment confirmation | Mettles" };

export default async function PlanDone() {
  const { email, workspace } = await billingViewer("/plan/done");
  const { subscription, watches, usage } = await billingView(workspace.id);
  const confirmed = subscription && (subscription.status === "active" || subscription.status === "canceling")
    && watches && subscription.paidCents !== null ? subscription : null;
  const plan = confirmed ? plans[confirmed.plan] : null;
  return (
    <WorkspaceFrame active="Settings" used={usage.sites} limit={plan?.limits.sites ?? 0}>
      {plan && confirmed ? (
        <Panel tone="tint" className="payment-done">
          <p className="payment-received"><span className="payment-check" aria-hidden="true">✓</span><span>Payment received</span></p>
          <h1>You&apos;re on the {plan.name} plan</h1>
          <p>You paid {paymentAmount(confirmed.paidCents!)}.
            {confirmed.status === "active" && confirmed.periodEnd
              ? <> Your next payment is {paymentDate(confirmed.periodEnd, workspace.timeZone)}, and a receipt is on its way to {email}.</>
              : <> A receipt is on its way to {email}.</>}
          </p>
          <ButtonLink href="/app/sites/add">Add your sites</ButtonLink>
        </Panel>
      ) : (
        <Panel tone="tint" className="payment-done">
          <h1>Confirming your payment</h1>
          <p role="status">We&apos;re waiting for confirmation. This page updates by itself.</p>
          <RefreshPayment />
        </Panel>
      )}
      <p className="payment-note">
        <a href="/app">See everything you can set up</a>
        If this page says &quot;Confirming your payment&quot; for more than a minute, you don&apos;t need to pay again. It updates by itself.
      </p>
    </WorkspaceFrame>
  );
}

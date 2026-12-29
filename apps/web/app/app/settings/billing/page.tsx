import { billingView, paymentReceipts, plans, usageLabels } from "@mettles/core/billing";
import { env, now } from "@mettles/core/providers";
import { Button, ButtonLink, Panel, PlainTable } from "@mettles/ui";
import { WorkspaceFrame } from "../../../workspace-frame";
import { billingViewer, paymentAmount, paymentDate } from "../../../billing-viewer";
import { changePlan, openPaymentPortal } from "./actions";
import "../../../billing.css";

export const metadata = { title: "Billing | Mettles" };

const settings = [
  ["/app/settings/alerts", "Alerts"], ["/app/settings/connect", "Slack and webhooks"],
  ["/app/settings/billing", "Billing"], ["/app/settings/account", "Account"],
] as const;

export default async function BillingPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { workspace } = await billingViewer("/app/settings/billing");
  const { subscription, watches, usage, overages } = await billingView(workspace.id);
  const { error } = await searchParams;
  const canPay = env().PAID_SIGNUP === "1";
  const plan = plans[subscription?.plan ?? "check"];
  const receipts = await paymentReceipts(workspace.paymentCustomerId);
  const failed = subscription?.status === "past_due" && subscription.graceUntil;
  const days = failed ? Math.max(1, Math.ceil((subscription.graceUntil!.getTime() - now().getTime()) / 86_400_000)) : 0;
  const periodEnd = subscription?.periodEnd && paymentDate(subscription.periodEnd, workspace.timeZone);
  const term = failed || subscription?.paidThrough;
  const watchThrough = watches && term ? paymentDate(term, workspace.timeZone) : null;
  const paymentForm = (label: string, variant: "primary" | "dark" = "primary") => canPay && workspace.paymentCustomerId
    ? <form action={openPaymentPortal}><Button variant={variant}>{label}</Button></form> : null;
  return (
    <WorkspaceFrame active="Settings" used={usage.sites} limit={plan.limits.sites}>
      <nav aria-label="Settings" className="billing-tabs">
        {settings.map(([href, title]) => <a key={href} href={href} aria-current={title === "Billing" ? "page" : undefined}>{title}</a>)}
      </nav>
      <h1>Billing</h1>
      {error && <p role="alert">We couldn&apos;t update your payment. Try again.</p>}
      {failed && (
        <Panel tone="alert" className="billing-status">
          <p>Billing{!watches && ", after 3 days"}</p>
          <h2><span aria-hidden="true">!</span> {watches ? "Your payment didn't go through" : "Watching is paused"}</h2>
          <p>{watches ? `Watching continues for ${days} more ${days === 1 ? "day" : "days"}. Update your card to keep it running.`
            : `We aren't checking your ${usage.sites} sites. Your settings and history are safe. Update your card to restart.`}</p>
          {paymentForm("Update card", "dark")}
        </Panel>
      )}
      <div className="billing-cards">
        <Panel tone="blue">
          <h2>{plan.name}</h2>
          <p className="billing-price">{plan.monthlyDollars ? `$${plan.monthlyDollars}` : "Free"}{plan.monthlyDollars > 0 && <span> a month</span>}</p>
          <p>{periodEnd && subscription.status === "active" && <>Next payment {periodEnd}. </>}
            {subscription?.cardLast4 && <>Card ending {subscription.cardLast4}.</>}
          </p>
          {paymentForm("Manage payment")}
          {!subscription && <ButtonLink href={canPay ? "/plan" : "/notify"}>{canPay ? "Choose a plan" : "Tell me when it opens"}</ButtonLink>}
        </Panel>
        {subscription?.plan === "agency" && watches && canPay && (
          <Panel className="billing-switch">
            <h2 id="solo">Switch to Solo, ${plans.solo.monthlyDollars} a month</h2>
            {overages.length ? <>
              <ul>{overages.map(({ item, remove }) => <li key={item}>Remove {remove} {usageLabels[item].toLowerCase()} first.</li>)}</ul>
              {overages.some(overage => overage.item === "sites") && <a href="/app/sites/remove?plan=solo">Choose sites to remove</a>}
            </> : <>
              <p>Solo watches {plans.solo.limits.sites} sites. Your workspace fits this plan.</p>
              <form action={changePlan.bind(null, "solo")}><Button variant="outline">Switch to Solo</Button></form>
            </>}
          </Panel>
        )}
      </div>
      <section className="billing-section">
        <h2>What you&apos;re using</h2>
        <PlainTable label="Workspace usage" columns={["", "Used", "Included"]}
          rows={Object.entries(usageLabels).map(([key, label]) => [label, usage[key as keyof typeof usage], plan.limits[key as keyof typeof usage]])} />
      </section>
      <section className="billing-section">
        <h2>Payments</h2>
        {receipts.length ? <PlainTable label="Payments" columns={["Date", "Plan", "Amount", "Receipt"]}
          rows={receipts.map(receipt => {
            const date = paymentDate(receipt.date, workspace.timeZone, "numeric");
            return [date, plans[receipt.plan].name, paymentAmount(receipt.amountCents),
              <a key={receipt.href} href={receipt.href} aria-label={`Open on Stripe, receipt for ${date}`}>Open on Stripe</a>];
          })} /> : <p>No payments yet.</p>}
      </section>
      {subscription && (subscription.status !== "canceled" || watches) && (
        <section className="billing-section">
          <h2>Cancel</h2>
          <p>{watchThrough && <>Watching continues until {watchThrough}. </>}Your sites and history are kept in case you come back.</p>
          {subscription.cancelAtPeriodEnd || subscription.status === "canceled" ? <p>Cancellation is scheduled.</p>
            : <form action={changePlan.bind(null, "cancel")}><Button variant="outline">Cancel plan</Button></form>}
        </section>
      )}
    </WorkspaceFrame>
  );
}

import { plans } from "@mettles/core/billing";
import { env } from "@mettles/core/providers";
import { Button, Panel } from "@mettles/ui";
import { redirect } from "next/navigation";
import { billingViewer } from "../billing-viewer";
import { choosePlan } from "./actions";

export const metadata = { title: "Choose a plan | Mettles" };

export default async function PlanPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (env().PAID_SIGNUP !== "1") redirect("/notify");
  await billingViewer("/plan");
  const { error } = await searchParams;
  return (
    <>
      <header className="plan-brand"><a className="billing-logo" href="/">mettles</a></header>
      <section className="choose-plan">
        <h1>How many sites do you look after?</h1>
        <p>Both plans include all six tools. You can switch or cancel any time.</p>
        {error && <p role="alert">{error === "plan" ? "Choose Solo or Agency." : "We couldn't open checkout. Try again."}</p>}
        <div className="choose-grid">
          {(["solo", "agency"] as const).map(key => {
            const plan = plans[key];
            return (
              <Panel key={key} className="choose-card" tone={plan.clientReports ? "blue" : "panel"}>
                <h2>{plan.name}</h2>
                <p className="billing-price">${plan.monthlyDollars}<span> a month</span></p>
                <ul>
                  <li>{plan.limits.sites} sites</li>
                  <li>{plan.limits.pages} pages checked for links</li>
                  <li>{plan.limits.forms} forms and {plan.limits.jobs} jobs</li>
                  {plan.clientReports && <li>Client reports</li>}
                  <li>{plan.historyDays === 365 ? "A year" : `${plan.historyDays} days`} of history</li>
                </ul>
                <form action={choosePlan}>
                  <input type="hidden" name="plan" value={key} />
                  <Button variant={plan.clientReports ? "primary" : "outline"}>Choose {plan.name}</Button>
                </form>
              </Panel>
            );
          })}
        </div>
        <p className="plan-note">You&apos;ll pay on a secure Stripe page. Not ready? <a href="/#check">Run a free check instead</a></p>
      </section>
    </>
  );
}

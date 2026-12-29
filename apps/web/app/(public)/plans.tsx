import { plans } from "@mettles/core/billing";
import { env } from "@mettles/core/providers";
import { ButtonLink, Panel } from "@mettles/ui";

const descriptions = {
  check: "Four one-off checks: mail, domain, links and security. No account needed.",
  solo: `All six tools for ${plans.solo.limits.sites} sites, with ${plans.solo.limits.forms} forms, ${plans.solo.limits.jobs} jobs and ${plans.solo.historyDays} days of history.`,
  agency: `All six tools for ${plans.agency.limits.sites} sites, with ${plans.agency.limits.forms} forms, ${plans.agency.limits.jobs} jobs, client reports and a year of history.`,
};

export function PlanCards({ home = false }: { home?: boolean }) {
  const paidSignup = env().PAID_SIGNUP === "1";
  const Heading = home ? "h3" : "h2";
  return (
    <div className="plan-grid">
      {(["check", "solo", "agency"] as const).map(key => {
        const { name, monthlyDollars } = plans[key];
        const free = key === "check";
        return (
          <Panel key={name} tone={name === "Agency" ? "blue" : home ? "plain" : "panel"} className="plan-card">
            <Heading>{name}</Heading>
            <p className="plan-price">{free ? "Free" : `$${monthlyDollars}`}{!free && <span> a month</span>}</p>
            <p className="plan-summary">{descriptions[key]}</p>
            <ButtonLink variant={name === "Agency" ? "primary" : "outline"} href={free ? "/#check" : paidSignup ? "/signup" : "/notify"}>
              {free ? (home ? "Check a domain" : "Run free checks") : paidSignup ? `Get ${name}` : "Tell me when it opens"}
            </ButtonLink>
          </Panel>
        );
      })}
    </div>
  );
}

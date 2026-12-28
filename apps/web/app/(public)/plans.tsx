import { env } from "@mettles/core/providers";
import { ButtonLink, Panel } from "@mettles/ui";

const plans = [
  { name: "Check", price: "Free", description: "Four one-off checks: mail, domain, links and security. No account needed." },
  { name: "Solo", price: "$12", description: "All six tools for 5 sites, with 2 forms, 5 jobs and 90 days of history." },
  { name: "Agency", price: "$49", description: "All six tools for 50 sites, with 20 forms, 50 jobs, client reports and a year of history." },
] as const;

export function PlanCards({ home = false }: { home?: boolean }) {
  const paidSignup = env().PAID_SIGNUP === "1";
  const Heading = home ? "h3" : "h2";
  return (
    <div className="plan-grid">
      {plans.map(({ name, price, description }) => {
        const free = name === "Check";
        return (
          <Panel key={name} tone={name === "Agency" ? "blue" : home ? "plain" : "panel"} className="plan-card">
            <Heading>{name}</Heading>
            <p className="plan-price">{price}{!free && <span> a month</span>}</p>
            <p className="plan-summary">{description}</p>
            <ButtonLink variant={name === "Agency" ? "primary" : "outline"} href={free ? "/#check" : paidSignup ? "/signup" : "/notify"}>
              {free ? (home ? "Check a domain" : "Run free checks") : paidSignup ? `Get ${name}` : "Tell me when it opens"}
            </ButtonLink>
          </Panel>
        );
      })}
    </div>
  );
}

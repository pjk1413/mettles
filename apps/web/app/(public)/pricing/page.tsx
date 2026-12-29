import { plans } from "@mettles/core/billing";
import { PlainTable, PublicHero, PublicSection, Questions } from "@mettles/ui";
import { PlanCards } from "../plans";
import { pageMetadata } from "../../public-pages";

export const metadata = pageMetadata("/pricing");

const { solo, agency } = plans;
const comparison = [
  ["Price", "Free", `$${solo.monthlyDollars} a month`, `$${agency.monthlyDollars} a month`],
  ["Watched sites", "None", solo.limits.sites, agency.limits.sites],
  ["Pages checked for links", "None", solo.limits.pages, agency.limits.pages],
  ["Forms tested", "None", solo.limits.forms, agency.limits.forms],
  ["Jobs", "None", solo.limits.jobs, agency.limits.jobs],
  ["People who get alerts", "None", solo.limits.recipients, agency.limits.recipients],
  ["Slack and webhook alerts", "No", solo.integrations ? "Yes" : "No", agency.integrations ? "Yes" : "No"],
  ["Change history", "None", `${solo.historyDays} days`, agency.historyDays === 365 ? "1 year" : `${agency.historyDays} days`],
  ["Client reports", "No", solo.clientReports ? "Yes" : "No", agency.clientReports ? "Yes" : "No"],
] as const;

const questions = [
  ["What happens when I reach a limit?", "You can't add more until you remove something or change plans. We never charge extra automatically."],
  ["Can I cancel?", "Yes, any time from the billing page. Watching continues until the end of the month you've paid for."],
  ["Do I need to own the domains?", "You can watch public records for any site you're responsible for. Testing a form needs proof that you control the site."],
  ["Is there a free trial?", "No. The free checks show you what Mettles finds before you pay."],
] as const;

export default function Pricing() {
  return (
    <>
      <PublicHero title={`Free to check. From $${solo.monthlyDollars} a month to watch.`}>
        Every paid plan includes all six tools. The only difference is how much you look after.
      </PublicHero>
      <PublicSection><PlanCards /></PublicSection>
      <PublicSection className="pricing-table">
        <h2>Compare plans</h2>
        <PlainTable label="Compare plans" columns={["", "Check", "Solo", "Agency"]} rows={comparison} />
      </PublicSection>
      <PublicSection tone="tint">
        <h2>Common questions</h2>
        <Questions entries={questions} />
      </PublicSection>
    </>
  );
}

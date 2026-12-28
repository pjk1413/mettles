import { PlainTable, PublicHero, PublicSection, Questions } from "@mettles/ui";
import { PlanCards } from "../plans";
import { pageMetadata } from "../../public-pages";

export const metadata = pageMetadata("/pricing");

const comparison = [
  ["Price", "Free", "$12 a month", "$49 a month"],
  ["Watched sites", "None", "5", "50"],
  ["Pages checked for links", "None", "5", "100"],
  ["Forms tested", "None", "2", "20"],
  ["Jobs", "None", "5", "50"],
  ["People who get alerts", "None", "2", "10"],
  ["Slack and webhook alerts", "No", "Yes", "Yes"],
  ["Change history", "None", "90 days", "1 year"],
  ["Client reports", "No", "No", "Yes"],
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
      <PublicHero title="Free to check. From $12 a month to watch.">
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

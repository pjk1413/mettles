import { pendingText } from "@mettles/core";
import { messageLength } from "@mettles/core/support";
import { Panel, PublicHero, PublicSection, Questions } from "@mettles/ui";
import { SupportForm } from "../forms";
import { pageMetadata } from "../../public-pages";

export const metadata = pageMetadata("/support");

const questions = [
  ["Why did I get an alert for a change I made?", 'We can\'t tell who made a change. Choose "This was expected" and we\'ll treat the new value as normal.'],
  ['Why does a check say "couldn\'t check"?', "The other server didn't answer or turned us away. It doesn't mean anything is broken."],
  ["Can you fix the problem for me?", "No. We explain the fix, and you make the change where your domain or site is managed."],
  ["How do I cancel?", "Open Billing and choose Cancel plan."],
] as const;

export default async function Support({ searchParams }: { searchParams: Promise<{ sent?: string | string[] }> }) {
  const { sent } = await searchParams;
  return (
    <>
      <PublicHero title="How can we help?">Most answers are below. If yours isn&apos;t, send us a message.</PublicHero>
      <PublicSection>
        <div className="support-columns">
          <div>
            <h2>Quick answers</h2>
            <Questions entries={questions} />
          </div>
          <Panel tone="tint">
            <h2 className="small-heading">Send a message</h2>
            <SupportForm sent={sent === "1"} maxLength={messageLength} />
            <p className="section-note">Or write to {pendingText.supportEmail}. We reply within {pendingText.replyTime}.</p>
          </Panel>
        </div>
      </PublicSection>
    </>
  );
}

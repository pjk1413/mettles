import { ButtonLink, Panel, PlainTable, PublicHero, PublicSection } from "@mettles/ui";
import { pageMetadata } from "../../public-pages";

export const metadata = pageMetadata("/watch");

const answers = [
  ["What changed?", "The old value and the new one, side by side."],
  ["Does it matter?", "Plain words about who is affected."],
  ["What do I do?", "Steps to fix it, or one click to say it was planned."],
] as const;

const checks = [
  ["Mail", "SPF, DKIM, DMARC and MX records", "Every hour"],
  ["Domains", "DNS records", "Every hour"],
  ["Domains", "Redirects and whether the site responds", "Every 15 minutes"],
  ["Domains", "Certificates", "Every day"],
  ["Links", "Links on the pages you choose", "Every day"],
  ["Security", "Six common security headers", "Every day"],
  ["Forms", "A marked test lead, from the form to the inbox", "Every day"],
  ["Jobs", "Whether your backups and scripts checked in", "On the job's own schedule"],
] as const;

const quiet = [
  ["We check twice", "A single hiccup never sends an alert."],
  ["One email per problem", "Related changes arrive together, and you hear again when it's fixed."],
  ["You stay in control", "We never change your DNS or your sites."],
] as const;

export default function Watch() {
  return (
    <>
      <PublicHero title="Find out before your client calls you" action={<ButtonLink href="/pricing">See pricing</ButtonLink>}>
        Watch keeps checking every site you look after. You only hear from it when something changes.
      </PublicHero>
      <PublicSection>
        <div className="watch-alert">
          <div>
            <h2>Every alert answers three questions</h2>
            <div className="watch-answers">
              {answers.map(([question, answer]) => <div key={question}><h3>{question}</h3><p>{answer}</p></div>)}
            </div>
          </div>
          <Panel tone="alert">
            <p className="sample-alert">Sample alert: cedarclinic.example</p>
            <h3>Contact form leads have stopped arriving</h3>
            <p>The form still says &quot;thanks&quot;, but two test leads never came through. Real ones may be lost too.</p>
            <p><strong>Start here:</strong> check the form&apos;s email settings, then look in the site&apos;s saved entries for missed leads.</p>
          </Panel>
        </div>
      </PublicSection>
      <PublicSection tone="tint" className="watch-table">
        <h2>What gets checked, and how often</h2>
        <PlainTable label="Watch check frequency" columns={["Tool", "What it watches", "How often"]} rows={checks} />
      </PublicSection>
      <PublicSection>
        <h2>Built to stay quiet</h2>
        <div className="watch-quiet">
          {quiet.map(([title, description]) => <div key={title}><h3>{title}</h3><p>{description}</p></div>)}
        </div>
      </PublicSection>
    </>
  );
}

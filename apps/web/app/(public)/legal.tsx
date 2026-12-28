import { pendingText } from "@mettles/core";
import { PublicHero, PublicSection } from "@mettles/ui";

export function LegalPage({ title, sections }: { title: string; sections: ReadonlyArray<readonly [string, string]> }) {
  return (
    <>
      <PublicHero title={title}>
        Draft for layout. A lawyer needs to approve the final wording. Last updated {pendingText.date}.
      </PublicHero>
      <PublicSection>
        <div className="legal-copy">
          {sections.map(([heading, text]) => (
            <section key={heading}><h2>{heading}</h2><p>{text}</p></section>
          ))}
        </div>
      </PublicSection>
    </>
  );
}

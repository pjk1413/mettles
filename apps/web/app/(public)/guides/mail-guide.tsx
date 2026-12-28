import { Panel, PublicHero, PublicSection } from "@mettles/ui";
import { CheckForm } from "../../check-form";
import { guides, type GuideType } from "./content";
import "./guide.css";

const policyTones = ["plain", "tint", "blue"] as const;

export function MailGuide({ type }: { type: GuideType }) {
  const guide = guides[type];
  return (
    <article className="mail-guide">
      <PublicHero title={guide.title} action={<CheckForm button={`Check my ${type}`} destination="mail" />}>
        {guide.description}
      </PublicHero>
      <PublicSection>
        <h2>Read one in ten seconds</h2>
        <div className="guide-record">
          {guide.parts.map(([value, label, description], index) => (
            <div key={value}>
              <code className={index === guide.highlight ? "guide-highlight" : undefined}>{value}</code>
              <h3>{label}</h3>
              <p>{description}</p>
            </div>
          ))}
        </div>
      </PublicSection>
      <PublicSection tone="tint">
        <h2>{guide.section}</h2>
        <div className="guide-tips">
          {guide.tips.map((item, index) => (
            <Panel key={item.title} tone={type === "DMARC" ? policyTones[index] : "plain"}>
              <h3>{item.title}</h3>
              {"code" in item && <code>{item.code}</code>}
              <p>{item.text}</p>
            </Panel>
          ))}
        </div>
      </PublicSection>
      <PublicSection>
        <h2 className="small-heading" id="read-next">Read next</h2>
        <nav className="guide-related" aria-labelledby="read-next">
          {Object.entries(guides).filter(([name]) => name !== type).map(([name, next]) => (
            <a key={name} href={next.path}>{name}</a>
          ))}
        </nav>
      </PublicSection>
    </article>
  );
}

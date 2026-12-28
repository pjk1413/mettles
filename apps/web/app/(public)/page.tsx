import { Button, PublicSection, ToolBoard } from "@mettles/ui";
import { PlanCards } from "./plans";

const tools = [
  ["Mail", "Missing or broken SPF, DKIM, DMARC and MX records"],
  ["Domains", "DNS changes, expiring certificates, moved redirects and downtime"],
  ["Links", "Broken links, missing downloads and buttons that lead somewhere new"],
  ["Security", "Missing or weakened security headers"],
  ["Forms", "Contact forms that say thanks but never deliver the lead"],
  ["Jobs", "Backups and scripts that quietly stop running"],
] as const;

export default function Home() {
  return (
    <>
      <section className="public-hero">
        <div className="public-width home-hero">
          <div className="home-intro">
            <h1>The right tool for whatever breaks on a website</h1>
            <div>
              <p>Enter a domain to check its mail, DNS, links and security. You&apos;ll see what&apos;s wrong and exactly how to fix it.</p>
              <form id="check" action="/notify">
                <input aria-label="Your domain" type="text" placeholder="northpine.example" />
                <Button>Run free checks</Button>
              </form>
            </div>
          </div>
          <ToolBoard />
        </div>
      </section>
      <PublicSection className="home-tools">
        <h2>What each tool catches</h2>
        <div className="home-tool-grid">
          {tools.map(([tool, description]) => <div key={tool}><h3>{tool}</h3><p>{description}</p></div>)}
        </div>
      </PublicSection>
      <PublicSection tone="tint" className="home-plans">
        <h2>One plan covers the whole wall</h2>
        <PlanCards home />
      </PublicSection>
    </>
  );
}

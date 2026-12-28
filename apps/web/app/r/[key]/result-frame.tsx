import { env, now } from "@mettles/core/providers";
import { tools, type ResultTool, type ResultView } from "@mettles/core/results";
import { ButtonLink, Panel } from "@mettles/ui";
import type { ReactNode } from "react";
import { CheckForm } from "../../check-form";
import { CopyText } from "./result-actions";
import { problemCount, summary, toolTitles } from "./summary-data";

const watchCopy = {
  summary: "Watch repeats all of these checks and emails you when something changes.",
  mail: "Watch will recheck these records every hour and email you when one changes.",
  domain: "Watch checks DNS every hour and the site every 15 minutes.",
  links: "Watch checks the pages you choose every day and spots links that quietly change destination.",
  security: "Watch tells you if one of these headers disappears after an update.",
};
const scopeCopy = {
  summary: "These checks look at public records and one page. They don't test the whole site or guarantee that mail reaches the inbox.",
  mail: "These records help receivers trust your mail. Passing doesn't guarantee it reaches the inbox.",
  domain: "This is one look at one moment. It can't tell you whether the site was down earlier today.",
  links: "We checked the links on one page, not the whole site.",
  security: "This checks headers only. It isn't a security audit and can't tell you whether the site is safe.",
};

export function ResultFrame({ result, resultKey, active, heading, description, children }: {
  result: ResultView;
  resultKey: string;
  active: "summary" | ResultTool;
  heading: string;
  description: string;
  children: ReactNode;
}) {
  const items = summary(result);
  const total = problemCount(items);
  const checked = now().getTime() - result.createdAt.getTime() < 60_000 ? "just now"
    : new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" }).format(result.createdAt);
  const path = `/r/${resultKey}`;
  const paid = env().PAID_SIGNUP === "1";
  return (
    <main>
      <div className="public-hero result-hero">
        <div className="result-width">
          <div className="result-brand"><a href="/">mettles</a><CheckForm domain={result.domain} button="Check" /></div>
          <p className="result-date">{result.domain}, checked {checked}</p>
          <h1>{heading}</h1>
          <p className="result-lead">{description}</p>
          <nav aria-label="Check results" className="result-tabs">
            <a href={path} aria-current={active === "summary" ? "page" : undefined}><strong>Summary</strong><span>{total ? `${total} to fix` : "No problems"}</span></a>
            {tools.map(tool => {
              const own = items.filter(item => item.tool === tool);
              const count = problemCount(own);
              const state = result.parts.find(part => part.tool === tool)?.status;
              const label = count ? `${count} to fix` : state !== "done" ? "Still checking"
                : own.some(item => item.status === "unknown") ? "Couldn't check"
                : own.some(item => item.status === "advice") ? "Can improve" : "All good";
              return <a key={tool} href={`${path}/${tool}`} aria-current={active === tool ? "page" : undefined}><strong>{toolTitles[tool]}</strong><span>{label}</span></a>;
            })}
          </nav>
        </div>
      </div>
      <div className={`result-width result-columns result-${active} ${active === "mail" || active === "domain" ? "wide-detail" : ""}`}>
        <div>{children}</div>
        <aside className="result-aside">
          <Panel tone="tint">
            <h2>Know if it breaks later</h2>
            <p>{watchCopy[active]}</p>
            <ButtonLink href={paid ? "/signup" : "/notify"}>{paid ? "Get Watch" : "Tell me when it opens"}</ButtonLink>
          </Panel>
          <section>
            <h2>Share this result</h2>
            <p>Anyone with the link can see it for 30 days.</p>
            <CopyText variant="outline" text={active === "summary" ? path : `${path}/${active}`} fullLink label="Copy link" />
          </section>
          <section>
            <h2>What this doesn&apos;t tell you</h2>
            <p>{scopeCopy[active]}</p>
          </section>
        </aside>
      </div>
    </main>
  );
}

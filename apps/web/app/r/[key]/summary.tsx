import { env, now } from "@mettles/core/providers";
import { tools, type ResultView } from "@mettles/core/results";
import { ButtonLink, Panel } from "@mettles/ui";
import { CheckForm } from "../../check-form";
import { CopyResultLink } from "./copy-link";
import { problemCount, summary, toolTitles, type SummaryItem } from "./summary-data";

function SummaryRows({ title, rows }: { title: string; rows: SummaryItem[] }) {
  if (!rows.length) return null;
  return (
    <section className="summary-list" aria-label={title}>
      <h2>{title}</h2>
      <ul>{rows.map((item, index) => (
        <li key={index}>
          <span className={`summary-mark summary-${item.status}`} aria-hidden="true">{item.status === "pass" ? "✓" : "−"}</span>
          <div><strong>{item.title}</strong><p>{item.detail}</p></div>
        </li>
      ))}</ul>
    </section>
  );
}

export function CheckSummary({ result, resultKey, partial }: { result: ResultView; resultKey: string; partial: boolean }) {
  const items = summary(result);
  const problems = items.filter(item => item.status === "problem");
  const working = items.filter(item => item.status === "pass");
  const unknown = items.filter(item => item.status === "unknown" || item.status === "not_checked");
  const advice = items.filter(item => item.status === "advice");
  const total = problems.length;
  const heading = total ? `${total} ${total === 1 ? "thing" : "things"} to fix${working.length > total ? ", and most of it is in good shape" : ""}`
    : partial ? "Results so far" : working.length || advice.length ? "No problems found" : "We couldn't finish these checks";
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
          <p className="result-lead">
            {partial ? "Here are the checks that have finished so far." : "We ran all four free checks."}
            {problems[0]?.tool === "mail" && " Start with mail, because it affects whether people trust messages from this domain."}
          </p>
          <nav aria-label="Check results" className="result-tabs">
            <a href={path} aria-current="page"><strong>Summary</strong><span>{total ? `${total} to fix` : "No problems"}</span></a>
            {tools.map(tool => {
              const own = items.filter(item => item.tool === tool);
              const count = problemCount(own);
              const state = result.parts.find(part => part.tool === tool)?.status;
              const label = count ? `${count} to fix` : state !== "done" ? "Still checking"
                : own.some(item => item.status === "unknown") ? "Couldn't check"
                : own.some(item => item.status === "advice") ? "Can improve" : "All good";
              return <a key={tool} href={`${path}/${tool}`}><strong>{toolTitles[tool]}</strong><span>{label}</span></a>;
            })}
          </nav>
        </div>
      </div>
      <div className="result-width result-columns">
        <div>
          {problems.map((item, index) => (
            <Panel key={index} tone="alert" className="result-problem">
              <div><p className="problem-tool">{toolTitles[item.tool]}</p><h2>{item.title}</h2><p>{item.detail}</p></div>
              <ButtonLink variant="dark" href={`${path}/${item.tool}`}>See the fix</ButtonLink>
            </Panel>
          ))}
          <SummaryRows title="Working well" rows={working} />
          <SummaryRows title="Couldn't be checked" rows={unknown} />
          <SummaryRows title="Could be better" rows={advice} />
        </div>
        <aside className="result-aside">
          <Panel tone="tint">
            <h2>Know if it breaks later</h2>
            <p>Watch repeats all of these checks and emails you when something changes.</p>
            <ButtonLink href={paid ? "/signup" : "/notify"}>{paid ? "Get Watch" : "Tell me when it opens"}</ButtonLink>
          </Panel>
          <section>
            <h2>Share this result</h2>
            <p>Anyone with the link can see it for 30 days.</p>
            <CopyResultLink path={path} />
          </section>
          <section>
            <h2>What this doesn&apos;t tell you</h2>
            <p>These checks look at public records and one page. They don&apos;t test the whole site or guarantee that mail reaches the inbox.</p>
          </section>
        </aside>
      </div>
    </main>
  );
}

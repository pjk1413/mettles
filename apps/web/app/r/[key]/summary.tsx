import type { ResultView } from "@mettles/core/results";
import { ButtonLink, Panel } from "@mettles/ui";
import { ResultFrame } from "./result-frame";
import { summary, toolTitles, type SummaryItem } from "./summary-data";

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
  const path = `/r/${resultKey}`;
  const description = (partial ? "Here are the checks that have finished so far." : "We ran all four free checks.")
    + (problems[0]?.tool === "mail" ? " Start with mail, because it affects whether people trust messages from this domain." : "");
  return (
    <ResultFrame result={result} resultKey={resultKey} active="summary" heading={heading} description={description}>
      {problems.map((item, index) => (
            <Panel key={index} tone="alert" className="result-problem">
              <div><p className="problem-tool">{toolTitles[item.tool]}</p><h2>{item.title}</h2><p>{item.detail}</p></div>
              <ButtonLink variant="dark" href={`${path}/${item.tool}`}>See the fix</ButtonLink>
            </Panel>
          ))}
      <SummaryRows title="Working well" rows={working} />
      <SummaryRows title="Couldn't be checked" rows={unknown} />
      <SummaryRows title="Could be better" rows={advice} />
    </ResultFrame>
  );
}

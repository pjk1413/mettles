import type { ResultView } from "@mettles/core/results";
import { ButtonLink, PublicFooter, PublicHeader, ToolDrawing } from "@mettles/ui";
import { problemCount, summary, toolTitles } from "./summary-data";

export function Checking({ result, resultKey }: { result: ResultView; resultKey: string }) {
  const items = summary(result);
  return (
    <>
      <PublicHeader />
      <main>
        <section className="public-hero">
          <div className="public-width hero-content checking">
            <h1>Checking {result.domain}</h1>
            <p>This usually takes under a minute. Results open by themselves when they&apos;re ready.</p>
            <div className="progress-tools">
              {result.parts.map(part => {
                const own = items.filter(item => item.tool === part.tool);
                const problems = problemCount(own);
                const hasAdvice = own.some(item => item.status === "advice");
                const hasUnknown = own.some(item => item.status === "unknown");
                const state = part.status === "waiting" ? "Up next" : part.status === "running" ? "Checking…"
                  : problems ? `Done, ${problems} ${problems === 1 ? "thing" : "things"} to fix`
                  : hasUnknown ? "Done, some checks were unavailable" : hasAdvice ? "Done, could be better" : "Done, all good";
                return (
                  <section className={`progress-tool progress-${part.status}`} key={part.tool}>
                    <div className="progress-tool-picture"><ToolDrawing tool={part.tool} /></div>
                    <div><h2>{toolTitles[part.tool]}</h2><p>{state}</p></div>
                  </section>
                );
              })}
            </div>
            <ButtonLink href={`/r/${resultKey}?partial=1`}>See results so far</ButtonLink>
          </div>
        </section>
        <div className="public-section public-width checking-note">
          <p>You can close this page. Your results will stay at this address for 30 days.</p>
        </div>
      </main>
      <PublicFooter />
    </>
  );
}

import { securityLosses, type SiteIssue } from "@mettles/core/watching";
import { ShareSteps, Steps, Values } from "../../../r/[key]/fix-components";
import { CopyText } from "../../../r/[key]/result-actions";
import { fixCopy, foundWhen, issueTitle, showReading } from "../watch-copy";
import { checkIssue, setExpected } from "./actions";
import { WatchButton } from "./watch-button";

export function SiteFix({ issue, domain, provider, timeZone, at }: {
  issue: SiteIssue; domain: string; provider: string | null; timeZone: string; at: Date;
}) {
  const title = issueTitle(issue, at);
  const { why, steps } = fixCopy(issue, domain, provider, timeZone);
  const losses = securityLosses(issue.before, issue.after);
  const before = losses.length ? losses.map(pair => `${pair.before.name}: ${pair.before.value}`).join("\n") : showReading(issue.before, timeZone);
  const after = losses.length ? losses.map(pair => `${pair.after.name}: ${pair.after.value ?? "Not set"}`).join("\n") : showReading(issue.after, timeZone);
  const oldRecord = issue.before?.type === "records" ? issue.before.values.join("\n") : "";
  const formerHost = issue.before?.type === "records" ? issue.before.values[0]?.split(" ")[1] : undefined;
  const current = issue.signal === "mx" && issue.after.type === "records" && issue.after.values.length === 1
    ? /^(\d+) (\S+)$/u.exec(issue.after.values[0]!) : null;
  return (
    <article id={`issue-${issue.id}`} className="watch-fix">
      <p className="watch-fix-urgency"><span className="watch-mark problem" aria-hidden="true">!</span>
        {issue.urgency === "now" ? "Fix now" : "Fix this week"}, found {foundWhen(issue.openedAt, at, timeZone)}
      </p>
      <h2>{title}</h2>
      <p className="watch-fix-why">{why}</p>
      {current && current[2] !== "." && (
        <div className="watch-record-parts">
          <div><code>{current[1]}</code><strong>Try this server first</strong><p>Lower numbers go first.</p></div>
          <div><code>{current[2]}</code><strong>Deliver mail here</strong>{formerHost && <p>{formerHost === "." ? "The site didn’t accept incoming mail." : `It used to be ${formerHost}.`}</p>}</div>
        </div>
      )}
      {issue.signal === "dmarc" && issue.after.type === "records" && !issue.after.values.length && oldRecord &&
        <Values rows={[["Type", "TXT"], ["Name", "_dmarc"], ["Value", oldRecord]]} />}
      <Values rows={[["Before", before], ["Now", after]]} />
      <Steps steps={steps} />
      <div className="watch-actions">
        <form action={checkIssue.bind(null, domain)}>
          <input type="hidden" name="issue" value={issue.id} />
          <WatchButton variant="dark" busy="Checking…">I fixed it, check now</WatchButton>
        </form>
        {oldRecord && <CopyText text={oldRecord} label={issue.signal === "dmarc" ? "Copy value" : "Copy old record"} variant="outline" />}
        <form id={`expected-${issue.id}`} action={setExpected.bind(null, domain, false)}>
          <input type="hidden" name="issue" value={issue.id} />
          <WatchButton>This was expected</WatchButton>
        </form>
        <ShareSteps title={`${title} · ${domain}`} steps={steps} record={oldRecord || undefined} />
      </div>
    </article>
  );
}

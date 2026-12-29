import type { formDetail } from "@mettles/core/forms";
import { ButtonLink, PlainTable } from "@mettles/ui";
import { ShareSteps } from "../../../../r/[key]/fix-components";
import { dateTime } from "../../watch-copy";
import { WatchButton } from "../watch-button";
import { testSiteForm } from "./actions";

type Detail = NonNullable<Awaited<ReturnType<typeof formDetail>>>;
type Saved = Detail["form"];
type Run = Detail["tests"][number];

const steps = [
  "Open the site’s saved form entries and send any missed leads to the client.",
  "Check that the form still sends to the test address and the client’s inbox.",
  "Check that the sending address uses the client’s own domain.",
];
const status: Record<Run["status"], string> = {
  sending: "Sending test", waiting: "Waiting for the lead", arrived: "Arrived", missed: "Never arrived", unavailable: "Couldn’t test",
};

export function FormHistory({ tests, timeZone }: { tests: Run[]; timeZone: string }) {
  return <section>
    <h2>Test history</h2>
    {tests.length ? <PlainTable label="Test history" columns={["When", "Result", "Details"]} rows={tests.map(test => {
      const elapsed = test.arrivedAt ? Math.max(0, Math.round((test.arrivedAt.getTime() - test.sentAt.getTime()) / 1000)) : 0;
      const details = test.reason || (test.status === "arrived" ? `In ${elapsed} seconds` : test.attempt === 2 ? "Second try"
        : test.status === "missed" ? "Waited 10 minutes" : "First try");
      const tone = test.status === "arrived" ? "good" : test.status === "missed" ? "problem" : "quiet";
      return [
        dateTime(test.sentAt, timeZone),
        <span key="status" className="form-result"><span className={`watch-mark ${tone}`} aria-hidden="true">{tone === "good" ? "✓" : tone === "problem" ? "!" : "–"}</span>
          <span>{status[test.status]}</span></span>,
        details,
      ];
    })} /> : <p>No tests sent yet.</p>}
  </section>;
}

export function FormIssue({ form, domain, timeZone, fromSite = false }: { form: Saved; domain: string; timeZone: string; fromSite?: boolean }) {
  if (!form.issueAt) return null;
  return <article className="watch-fix form-fix">
    <p className="watch-fix-urgency"><span className="watch-mark problem" aria-hidden="true">!</span>
      Fix now, since {dateTime(form.issueAt, timeZone)}
    </p>
    <h2>{fromSite ? "Contact form leads aren’t arriving" : "Leads aren’t arriving"}</h2>
    <p>Neither of the two test leads sent to the form at {new URL(form.url).pathname} arrived. Real ones may be lost too.</p>
    <h3>How to fix it</h3>
    <ol>{steps.map(step => <li key={step}>{step}</li>)}</ol>
    <div className="watch-actions">
      {fromSite ? <ButtonLink href={`/app/sites/${encodeURIComponent(domain)}/forms/${form.id}`} variant="dark">Open this form</ButtonLink>
        : <form action={testSiteForm.bind(null, domain, form.id)}><WatchButton variant="dark" busy="Sending…">I fixed it, send a test</WatchButton></form>}
      <ShareSteps title={`Contact form leads aren’t arriving · ${domain}`} steps={steps} />
    </div>
  </article>;
}

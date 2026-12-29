import { formDetail, inspectSiteForm } from "@mettles/core/forms";
import { listSites } from "@mettles/core/sites";
import { ButtonLink, Panel, PlainTable } from "@mettles/ui";
import { notFound } from "next/navigation";
import { billingViewer } from "../../../../../billing-viewer";
import { CopyText } from "../../../../../r/[key]/result-actions";
import { SiteFrame } from "../../../site-frame";
import { WatchButton } from "../../watch-button";
import { startFormProof, testSiteForm } from "../actions";
import { FormHistory, FormIssue } from "../form-display";
import { formFieldRows } from "../form-copy";
import "../forms.css";

const messages: Record<string, string> = {
  saved: "Form settings saved.", waiting: "Test sent. We’ll watch for the lead.",
  missed: "The site didn’t accept the test lead. We’ll try once more.",
  uncertain: "We’re waiting to see if the test arrived.", unavailable: "We couldn’t test the form just now.",
  paused: "This form test is paused.", busy: "There’s a test in progress.", limited: "You can send a test once a minute.",
  invalid: "Enter a time for the daily test.",
  "pause-saved": "Daily tests paused.", "resume-saved": "Daily tests resumed.",
};

export default async function FormPage({ params, searchParams }: {
  params: Promise<{ domain: string; id: string }>;
  searchParams: Promise<{ message?: string }>;
}) {
  const { domain, id } = await params;
  const root = `/app/sites/${encodeURIComponent(domain)}`;
  const path = `${root}/forms/${encodeURIComponent(id)}`;
  const { workspaceId } = await billingViewer(path);
  const [{ message }, detail, sites] = await Promise.all([searchParams, formDetail(workspaceId, domain, id), listSites(workspaceId)]);
  if (!detail) notFound();
  const { form, timeZone, proof, sitePausedAt } = detail;
  const notice = typeof message === "string" && Object.hasOwn(messages, message) ? messages[message] : null;
  const setup = !form.enabledAt;
  const proved = proof === "proved";
  const preview = setup && proved ? await inspectSiteForm(workspaceId, domain, form.url) : null;
  const choice = preview?.state === "read" ? preview.forms.find(item => item.index === form.index && item.fingerprint === form.fingerprint) : null;
  return <SiteFrame workspaceId={workspaceId} used={sites.length}>
    <a className="back-to-sites" href={root}>{domain}</a>
    <div className="site-heading">
      <h1>{setup ? "Test a contact form" : form.name}</h1>
      {!setup && <ButtonLink variant="outline" href={path + "/edit"}>Edit test</ButtonLink>}
    </div>
    {setup && <p className="site-intro">Once a day we fill in the form with a marked test lead, then check that it arrives.</p>}
    {notice && <p className="watch-notice" role="status">{notice}</p>}
    {!setup && !proved && <Panel className="form-proof" tone="tint">
      <h2>Form tests are paused until proof returns</h2>
      <p>We send test leads with the site owner’s agreement. Prove the site, then return to this form.</p>
      <form action={startFormProof.bind(null, domain, id)}><WatchButton variant="primary">Prove you control this site</WatchButton></form>
    </Panel>}
    {setup ? <div className="form-columns">
      <section>
        <h2>Where is the form?</h2>
        <p className="form-page-address"><strong>Page address</strong><span>{form.url}</span></p>
        {!proved && <>
          <p className="form-notice">Found your form.</p>
          <Panel className="form-proof" tone="tint">
            <h2>One step first: show us you control this site</h2>
            <p>Add a DNS record or an HTTPS file to confirm the site owner’s agreement. You’ll come straight back here.</p>
            <form action={startFormProof.bind(null, domain, id)}><WatchButton variant="primary">Prove you control this site</WatchButton></form>
          </Panel>
          <h2>After that</h2>
          <ol><li>See what we’ll type</li><li>Tell us where the lead should arrive</li><li>Pick a time and send the first test</li></ol>
        </>}
        {choice && <><p className="form-notice">Found {choice.fields.length} fields. You’ve proved you control this site.</p>
          <h2>What we’ll type</h2>
          <PlainTable label="Test answers" columns={["Field", "Test answer"]} rows={formFieldRows(choice, form.address)} />
        </>}
        {proved && <>
          <h2>Where should the lead arrive?</h2>
          <p>Add this address to the people who receive the form’s emails. It’s how we know the lead got through.</p>
          <code className="form-code">{form.address}</code>
          <CopyText text={form.address} label="Copy address" variant="outline" />
          <h2>When should we test it?</h2>
          {choice && !form.pausedAt && !sitePausedAt && <form className="form-editor form-first-run" action={testSiteForm.bind(null, domain, id)}>
            <label htmlFor="first-form-time">Time each day ({timeZone})</label>
            <input id="first-form-time" name="firstTime" type="time" defaultValue={form.schedule} required />
            <WatchButton variant="primary" busy="Sending…">Send the first test</WatchButton>
          </form>}
          {!choice && <p className="form-error">We couldn’t read the saved form. <a href={path + "/edit"}>Edit test</a></p>}
        </>}
      </section>
      <Panel tone="tint" className="form-guide"><h2>Good to know</h2>
        {proved ? <><p>Test leads can show up in the client’s inbox or CRM. Let them know first.</p>
          <p>Forms with a CAPTCHA, a payment field or a file upload need a different test.</p></>
          : <p>Your form is saved. You can leave and finish later.</p>}
      </Panel>
    </div> : <>
      {form.pausedAt && <p className="watch-notice">Daily tests are paused.</p>}
      {form.issueAt ? <FormIssue form={form} domain={domain} timeZone={timeZone} /> : <p className="form-address">
        {form.lastArrivedAt ? "A test lead has arrived." : "Waiting for the first test lead."}
      </p>}
      <FormHistory tests={detail.tests} timeZone={timeZone} />
    </>}
  </SiteFrame>;
}

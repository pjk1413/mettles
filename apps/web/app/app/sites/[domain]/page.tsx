import { dnsProvider } from "@mettles/checks/domain-check";
import { workspacePlan } from "@mettles/core/billing";
import { workspaceForms } from "@mettles/core/forms";
import { jobSummaries } from "@mettles/core/jobs";
import { linkSiteStats } from "@mettles/core/link-pages";
import { now } from "@mettles/core/providers";
import { watchSiteDetail } from "@mettles/core/watching";
import { ButtonLink } from "@mettles/ui";
import { notFound } from "next/navigation";
import { billingViewer } from "../../../billing-viewer";
import { JobIssue } from "../../jobs/job-display";
import { SiteFrame } from "../site-frame";
import { FormIssue } from "./forms/form-display";
import { LinkFix } from "./link-fix";
import { SiteFix } from "./site-fix";
import { SiteHistory, SiteReadings } from "./site-readings";
import { SiteSettings } from "./site-settings";
import "../watching.css";

const mailSignals = ["mx", "spf", "dmarc", "dkim"];

const messages: Record<string, string> = {
  closed: "The issue is fixed.",
  still_here: "The issue is still there.",
  unknown: "We couldn’t check it just now. Try again in a minute.",
  busy: "This check is already running or switched off.",
  limited: "You can check this site once a minute.",
  checked: "Link check finished.",
  "link-ignored": "Link ignored.",
  "link-expected": "The new destination is now the starting point.",
  expected: "Change marked as expected. You can undo this in Recent changes.",
  undone: "Change reopened.",
  unavailable: "This issue has already changed.",
  settings: "Site settings saved.",
  selector: "Enter a DKIM selector such as s1.",
  paused: "Checks and alerts are paused for this site.",
  resumed: "Checks and alerts have resumed for this site.",
  "form-removed": "Form tests stopped and the form was removed.",
};

export default async function SitePage({ params, searchParams }: {
  params: Promise<{ domain: string }>;
  searchParams: Promise<{ message?: string }>;
}) {
  const { domain } = await params;
  const { workspaceId, workspace } = await billingViewer(`/app/sites/${encodeURIComponent(domain)}`);
  const detail = await watchSiteDetail(workspaceId, domain);
  if (!detail) notFound();
  const [linkStats, jobs, forms, plan, { message }] = await Promise.all([
    linkSiteStats(workspaceId, detail.site.id), jobSummaries(workspaceId, detail.site.id),
    workspaceForms(workspaceId, detail.site.id), workspacePlan(workspaceId), searchParams,
  ]);
  const notice = typeof message === "string" && Object.hasOwn(messages, message) ? messages[message] : null;
  const names = detail.readings.find(row => row.signal === "ns")?.value;
  const provider = names?.type === "records" ? dnsProvider(names.values) : null;
  const allUnknown = detail.readings.length > 0 && detail.readings.every(reading => !reading.value);
  const healthy = detail.settings.some(row => row.enabled) && detail.settings.every(row => !row.enabled || row.lastState === "known");
  const at = now();
  const timeZone = workspace.timeZone;
  const overdue = jobs.filter(({ job }) => job.lateDueAt);
  const formIssues = forms.filter(({ form }) => form.issueAt);
  const lastChange = detail.changes[0];
  const noticeTitle = message === "expected" ? "Got it"
    : message === "closed" && lastChange?.change.kind === "fixed" && mailSignals.includes(lastChange.signal ?? "")
      && !detail.problems.some(issue => mailSignals.includes(issue.signal))
      ? "Mail is back to normal" : null;
  return (
    <SiteFrame workspaceId={workspaceId} used={detail.siteCount}>
      <a className="back-to-sites" href="/app/sites">All sites</a>
      <div className="site-heading"><h1>{detail.site.domain}</h1>
        {plan === "agency" && <ButtonLink href={`/app/reports?site=${detail.site.id}`} variant="outline">Create client report</ButtonLink>}
      </div>
      {notice && (noticeTitle ? <div className="watch-notice">
        <strong>{noticeTitle}</strong><div role="status">{notice}</div>
      </div> : <p className="watch-notice" role="status">{notice}</p>)}
      {detail.site.pausedAt && message !== "paused" && <p className="watch-notice">Checks and alerts are paused for this site.</p>}
      {overdue.map(({ job }) => <JobIssue key={job.id} job={job} timeZone={timeZone} mode="site" />)}
      {formIssues.map(({ form }) => <FormIssue key={form.id} form={form} domain={domain} timeZone={timeZone} fromSite />)}
      {detail.problems.length ? detail.problems.map(issue => issue.signal === "links"
        ? <LinkFix key={issue.id} issue={issue} domain={domain} timeZone={timeZone} at={at} />
        : <SiteFix key={issue.id} issue={issue} domain={domain} provider={provider} timeZone={timeZone} at={at} />
      ) : !overdue.length && !formIssues.length && <div className="watch-calm watch-site-calm">
        <span className={`watch-mark ${healthy ? "" : "quiet"}`} aria-hidden="true">{healthy ? "✓" : "–"}</span>
        <strong>{allUnknown ? "We couldn’t check this site" : detail.readings.length ? "Nothing needs you on this site" : "Waiting for the first check"}</strong>
      </div>}
      <div className="watch-detail-columns">
        <SiteReadings detail={detail} timeZone={timeZone} at={at} links={linkStats} jobs={jobs} forms={forms} />
        <SiteHistory detail={detail} timeZone={timeZone} forms={forms} />
      </div>
      <SiteSettings detail={detail} expanded={message === "settings" || message === "selector" || message === "paused" || message === "resumed"} />
    </SiteFrame>
  );
}

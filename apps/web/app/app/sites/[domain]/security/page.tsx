import { watchSiteDetail } from "@mettles/core/watching";
import { Panel, PlainTable } from "@mettles/ui";
import { notFound } from "next/navigation";
import { billingViewer } from "../../../../billing-viewer";
import { headerReasons, headerTitles } from "../../../../r/[key]/copy/web";
import { SiteFrame } from "../../site-frame";
import { WatchButton } from "../watch-button";
import { checkHeaders } from "./actions";
import "../../watching.css";

export const metadata = { title: "Security headers | Mettles" };

const messages: Record<string, string> = {
  checked: "Security headers checked.",
  unknown: "We couldn’t check the headers just now.",
  paused: "Checks are paused for this site.",
  limited: "You can check this site once a minute.",
  busy: "This check is already running or switched off.",
};

export default async function SecurityPage({ params, searchParams }: {
  params: Promise<{ domain: string }>;
  searchParams: Promise<{ message?: string }>;
}) {
  const { domain } = await params;
  const root = `/app/sites/${encodeURIComponent(domain)}`;
  const { workspaceId } = await billingViewer(`${root}/security`);
  const detail = await watchSiteDetail(workspaceId, domain);
  if (!detail) notFound();
  const { message } = await searchParams;
  const notice = typeof message === "string" && Object.hasOwn(messages, message) ? messages[message] : null;
  const reading = detail.readings.find(row => row.signal === "security")?.value;
  const headers = reading?.type === "security" ? [...reading.headers].sort((a, b) => Number(!a.value) - Number(!b.value)) : [];
  const known = headers.length > 0;
  const present = headers.filter(header => header.value).length;
  const open = detail.problems.find(issue => issue.signal === "security");
  const monitor = detail.settings.find(row => row.kind === "security");
  return (
    <SiteFrame workspaceId={workspaceId} used={detail.siteCount}>
      <a className="back-to-sites" href={root}>{domain}</a>
      <div className="site-heading security-heading">
        <h1>Security headers</h1>
        <form action={checkHeaders.bind(null, domain)}><WatchButton busy="Checking…">Check now</WatchButton></form>
      </div>
      {notice && <p role="status" className="watch-notice">{notice}</p>}
      <p className="security-summary">{known ? `${present} of 6 are in place on ${domain}.`
        : monitor?.lastState === "unknown" ? "The headers couldn’t be checked." : "Waiting for the first check."}{" "}
        {open && <a href={`${root}#issue-${open.id}`}>See what changed</a>}
        {known && !open && monitor?.lastState === "known" && "No header changes to review."}
      </p>
      {known && <PlainTable label="Security headers" columns={["Header", "Status", "What it does"]} rows={headers.map(header => [
        headerTitles[header.name],
        <span className="security-status" key="status">
          <span className={`watch-mark ${header.status === "pass" ? "good" : "quiet"}`} aria-hidden="true">{header.status === "pass" ? "✓" : "–"}</span>
          {header.status === "pass" ? "In place" : header.value ? "Could be stronger" : "Not set"}
        </span>,
        headerReasons[header.name],
      ])} />}
      <Panel className="security-note" tone="tint">
        <h2>Not set isn’t always urgent</h2>
        <p>We alert you when a header disappears or weakens. A header that was never set won’t trigger an alert. This isn’t a security audit.</p>
      </Panel>
    </SiteFrame>
  );
}

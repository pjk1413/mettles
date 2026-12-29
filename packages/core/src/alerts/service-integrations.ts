import type { AlertEvent } from "../integrations";
import { env } from "../providers";
import { mxChange, type Reading, type Signal } from "../watching";
import type { AlertDelivery } from "./repo-events";

type EventRow = Pick<AlertDelivery, "change" | "issue" | "domain" | "siteId">;

function viewValues(value: Reading | null) {
  if (!value) return [];
  let values: string[];
  switch (value.type) {
    case "records": values = value.values; break;
    case "redirect": values = [`${value.protocol ? value.protocol + "//" : ""}${value.host}${value.path}`]; break;
    case "certificate": values = [value.validTo]; break;
    case "availability": values = [value.status ? `HTTP ${value.status}` : value.code]; break;
    case "links": values = value.problems.map(problem => problem.url); break;
    case "security": values = value.headers.map(header => `${header.name}: ${header.value ?? "Not set"}`); break;
  }
  return values.slice(0, 12).map(text => text.slice(0, 420));
}

function integrationTool(signal: Signal) {
  if (signal === "mx" || signal === "dkim" || signal === "dmarc" || signal === "spf") return "mail";
  if (["a", "aaaa", "cname", "ns", "txt"].includes(signal)) return "dns";
  return signal;
}

function issueHeading({ change, issue, domain }: EventRow): string {
  if (change.kind === "fixed") return `Fixed: ${integrationTool(issue.signal)} for ${domain}`;
  if (issue.signal === "mx") {
    const changed = mxChange(change.before, change.after);
    if (changed === "new_host") return "Incoming mail goes to a new server";
    if (changed === "removed") return "The MX records were removed";
    if (changed === "stopped") return "The site stopped accepting incoming mail";
    if (changed === "started") return "The site started accepting incoming mail";
    return "Incoming mail records changed";
  }
  switch (issue.signal) {
    case "availability": return "The site is not responding normally";
    case "certificate": return change.milestone ? `The certificate expires in ${change.milestone} days` : "The certificate needs attention";
    case "security": return "Security headers were removed or weakened";
    case "links": return "Links on the site need attention";
    case "redirects": return "The site’s redirect changed";
    default: return `${issue.signal.toUpperCase()} records changed`;
  }
}

export function integrationNotice(row: EventRow, category: string, sendAfter?: Date) {
  const { change, issue, domain } = row;
  const fixed = change.kind === "fixed";
  const urgent = !fixed && change.urgency === "now";
  const event: AlertEvent = {
    id: change.id, event: fixed ? "issue.fixed" : "issue.opened", domain,
    tool: integrationTool(issue.signal), title: issueHeading(row), before: viewValues(change.before), after: viewValues(change.after),
  };
  const root = `/app/sites/${encodeURIComponent(domain)}`;
  const link = issue.signal === "links" ? `${root}/links` : fixed ? root : `${root}#issue-${issue.id}`;
  return {
    event, sourceId: issue.id, urgent, sendAfter: urgent ? undefined : sendAfter,
    context: { category, issueId: issue.id, siteId: row.siteId },
    href: new URL(link, env().WEB_URL).href,
    expectedHref: !fixed && issue.signal !== "links" ? new URL(`${root}#expected-${issue.id}`, env().WEB_URL).href : undefined,
    advice: !fixed && issue.signal === "mx" ? "If nobody planned a mail move, restore the old record. New messages may not reach the client." : undefined,
  };
}

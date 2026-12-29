import { linkPageView, normalizedHost, type LinkPageView } from "@mettles/core/link-pages";
import { Button, ButtonLink, PlainTable } from "@mettles/ui";
import { notFound } from "next/navigation";
import { z } from "zod";
import { billingViewer } from "../../../../billing-viewer";
import { SiteFrame } from "../../site-frame";
import { dateTime } from "../../watch-copy";
import { checkPage, stopPage } from "./actions";
import "./links.css";

export const metadata = { title: "Link page details | Mettles" };

const uuid = z.uuid();
const messages: Record<string, string> = {
  checked: "Check finished.",
  busy: "The check is already running or switched off.",
  paused: "Checks are paused for this site.",
  limited: "You can check this site once a minute.",
  stopped: "This page has been removed from watching.",
};

function rank(row: LinkPageView["results"][number]) {
  return row.confirmed ? 0 : row.candidate ? 1 : row.finding.status === "unknown" ? 3 : 2;
}

function status(row: LinkPageView["results"][number]) {
  if (row.finding.status === "unknown") return "Couldn’t be checked";
  if (row.confirmed?.kind === "link_missing_file") return "Missing file";
  if (row.confirmed?.kind === "link_missing_page") return "Missing page";
  if (row.confirmed?.kind === "new_destination") return "New destination";
  if (row.candidate) return "Waiting for a second check";
  if (row.finding.status === "problem") return row.accepted ? "Expected" : "Waiting for a second check";
  return "Working";
}

export default async function LinkDetails({ params, searchParams }: {
  params: Promise<{ domain: string }>;
  searchParams: Promise<{ page?: string; message?: string }>;
}) {
  const { domain } = await params;
  const root = `/app/sites/${encodeURIComponent(domain)}`;
  const { workspaceId, workspace } = await billingViewer(`${root}/links`);
  const { page, message } = await searchParams;
  const selected = page === undefined ? null : uuid.safeParse(page);
  if (selected && !selected.success) notFound();
  const view = await linkPageView(workspaceId, domain, selected?.data);
  if (!view) notFound();
  const { pages, selected: current, usage } = view;
  const notice = typeof message === "string" && Object.hasOwn(messages, message) ? messages[message] : null;
  const results = [...view.results].sort((a, b) => rank(a) - rank(b) || a.finding.url.localeCompare(b.finding.url));

  return <SiteFrame workspaceId={workspaceId} used={usage.sites}>
    <a href={root} className="back-to-sites">{domain}</a>
    <div className="site-heading">
      <h1>{current ? new URL(current.url).pathname === "/" ? "Links on the home page" : `Links on ${new URL(current.url).pathname}` : "Links"}</h1>
      {current ? <form action={checkPage.bind(null, domain, current.id, false)}><Button variant="outline">Check now</Button></form> : null}
    </div>
    {notice && <p role="status" className="watch-notice">{notice}</p>}
    {!current ? <section className="watch-calm link-pages-found">
      <div><h2>No pages yet</h2><p>Choose a page and we’ll check its links every day.</p></div>
      <ButtonLink href={`${root}/links/add`} variant="outline">Add a page</ButtonLink>
    </section> : <>
      {pages.length > 1 && <nav aria-label="Pages checked" className="link-choices">{pages.map(item => (
        <a key={item.id} href={`${root}/links?page=${item.id}`} aria-current={item.id === current.id ? "page" : undefined}>{new URL(item.url).pathname}</a>
      ))}</nav>}
      <p>{results.length} {results.length === 1 ? "link" : "links"}{current.lastCheckedAt && `, last checked ${dateTime(current.lastCheckedAt, workspace.timeZone)}`}</p>
      {current.failedAt && <section className="watch-calm link-pages-found">
        <div><h2>The page didn’t open</h2><p>{current.lastCheckedAt ? "We’ll try again in an hour. The last good result is still shown." : "We’ll try again in an hour."}</p></div>
      </section>}
      {results.length > 0 && <PlainTable label="Links on this page" columns={["Link text", "Goes to", "Result"]} rows={results.map(row => {
        const address = new URL(row.confirmed?.url ?? row.finding.finalUrl ?? row.finding.url);
        const target = normalizedHost(address.hostname) === normalizedHost(domain) ? address.pathname + address.search
          : address.hostname + (address.pathname === "/" ? "" : address.pathname + address.search);
        const text = status(row);
        const mark = ["Missing file", "Missing page", "New destination"].includes(text) ? "problem" : text === "Working" ? "good" : "quiet";
        return [row.finding.text || "Untitled link", <code key="address">{target}</code>, <span className="link-result" key="status">
          <span className={`watch-mark ${mark}`} aria-hidden="true">{mark === "good" ? "✓" : mark === "problem" ? "!" : "–"}</span>
          <strong className={mark === "problem" ? "link-problem-label" : undefined}>{text}</strong>
        </span>];
      })} />}
      <div className="site-actions">
        <ButtonLink href={`${root}/links/add`} variant="outline">Add a page</ButtonLink>
        <details className="link-stop">
          <summary>Stop checking this page</summary>
          <p>Mettles will stop checking links on this page.</p>
          <form action={stopPage.bind(null, domain, current.id)}><Button variant="dark">Stop checking</Button></form>
        </details>
      </div>
    </>}
  </SiteFrame>;
}

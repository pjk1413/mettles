import { linkPageView, normalizedHost } from "@mettles/core/link-pages";
import { plans } from "@mettles/core/billing";
import { Button, ButtonLink } from "@mettles/ui";
import { notFound } from "next/navigation";
import { z } from "zod";
import { billingViewer } from "../../../../../billing-viewer";
import { SiteFrame } from "../../../site-frame";
import { addPage } from "../actions";
import "../links.css";

export const metadata = { title: "Add a page to check | Mettles" };

const messages: Record<string, string> = {
  invalid: "Enter an address on this site, such as its home page or /menu.",
  skip: "Enter valid links to skip, one per line, up to 200.",
  limit: "You’ve reached your plan’s page limit.",
};
const uuid = z.uuid();

export default async function AddLinkPage({ params, searchParams }: {
  params: Promise<{ domain: string }>;
  searchParams: Promise<{ page?: string; message?: string }>;
}) {
  const { domain } = await params;
  const root = `/app/sites/${encodeURIComponent(domain)}`;
  const { workspaceId } = await billingViewer(`${root}/links/add`);
  const { page, message } = await searchParams;
  const selected = page === undefined ? null : uuid.safeParse(page);
  if (selected && !selected.success) notFound();
  const view = await linkPageView(workspaceId, domain, selected?.data);
  if (!view) notFound();
  const { usage, plan, results } = view;
  const saved = selected && view.selected;
  const local = saved ? results.filter(row => normalizedHost(new URL(row.finding.finalUrl ?? row.finding.url).hostname) === normalizedHost(domain)).length : 0;
  const external = results.length - local;
  const issue = typeof message === "string" && Object.hasOwn(messages, message) ? messages[message] : null;
  return <SiteFrame workspaceId={workspaceId} used={usage.sites}>
    <a href={root} className="back-to-sites">{domain}</a>
    <h1>Check the links on a page</h1>
    <p className="link-intro">We open every link on the page once a day and tell you when one breaks or changes destination.</p>
    <div className="link-add">
      <form action={addPage.bind(null, domain)}>
        <label htmlFor="link-page-address">Page address</label>
        <input id="link-page-address" name="page" type="text" required defaultValue={saved ? saved.url : `https://${domain}/`} maxLength={2048} />
        <p>We check this page only, not the pages it links to.</p>
        <label htmlFor="link-skip">Links to skip (optional)</label>
        <textarea id="link-skip" name="skip" rows={4} defaultValue={saved ? saved.skip.join("\n") : ""} />
        <p>One per line. Skip links that change something when opened.</p>
        {issue && <p role="alert" className="site-error">{issue}</p>}
        <Button type="submit" variant="primary">Start checking</Button>
      </form>
      <div>
        {saved && <section className="watch-calm link-pages-found" aria-live="polite">
          <div>
            <h2><span className={`watch-mark ${saved.lastCheckedAt && !saved.failedAt ? "" : "quiet"}`} aria-hidden="true">
              {saved.lastCheckedAt && !saved.failedAt ? "✓" : "–"}
            </span> {saved.failedAt ? "The page didn’t open" : saved.lastCheckedAt ? `${results.length} ${results.length === 1 ? "link" : "links"} found` : "Waiting for the first check"}</h2>
            {saved.failedAt ? <p>We’ll try again in an hour.</p> : saved.lastCheckedAt && (
              <p>{local} {local === 1 ? "stays" : "stay"} on this site and {external} {external === 1 ? "goes" : "go"} to other sites.</p>
            )}
            <ButtonLink href={`${root}/links?page=${saved.id}`} variant="outline">See all links</ButtonLink>
          </div>
        </section>}
        <p>{usage.pages} of {plans[plan].limits.pages} pages used</p>
      </div>
    </div>
  </SiteFrame>;
}

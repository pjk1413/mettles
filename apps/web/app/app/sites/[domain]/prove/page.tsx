import { listSites } from "@mettles/core/sites";
import { siteProofView } from "@mettles/core/proofs";
import { Panel } from "@mettles/ui";
import { notFound, redirect } from "next/navigation";
import { billingViewer } from "../../../../billing-viewer";
import { CopyText } from "../../../../r/[key]/result-actions";
import { SiteFrame } from "../../site-frame";
import { dateTime } from "../../watch-copy";
import { WatchButton } from "../watch-button";
import { checkProofNow, startSiteProof } from "./actions";
import { proofFormPath } from "./form-return";
import "../../watching.css";
import "./proof.css";

export const metadata = { title: "Prove you control this site | Mettles" };

const messages: Record<string, string> = {
  limited: "You can check this proof once a minute.",
  busy: "We’re already checking this proof.",
  unavailable: "We couldn’t check this proof just now.",
  unknown: "We couldn’t check both methods just now.",
  paused: "Checks are paused for this site.",
};

export default async function ProvePage({ params, searchParams }: {
  params: Promise<{ domain: string }>;
  searchParams: Promise<{ message?: string; form?: string }>;
}) {
  const { domain } = await params;
  const root = `/app/sites/${encodeURIComponent(domain)}`;
  const { workspaceId, workspace } = await billingViewer(`${root}/prove`);
  const [view, sites, { message, form }] = await Promise.all([siteProofView(workspaceId, domain), listSites(workspaceId), searchParams]);
  if (!view) notFound();
  const { proof } = view;
  const back = await proofFormPath(workspaceId, domain, form);
  if (back && proof?.status === "proved") redirect(back);
  if (!proof) return <SiteFrame workspaceId={workspaceId} used={sites.length}>
    <a className="back-to-sites" href={back ?? root}>{back ? "Back to your form" : "Back to your site"}</a>
    <h1>Prove you control {domain}</h1>
    <p className="site-intro">Get the value to add as a DNS record or an HTTPS file.</p>
    <form action={startSiteProof.bind(null, domain, back ? form : undefined)}><WatchButton variant="primary">Get proof value</WatchButton></form>
  </SiteFrame>;
  const dnsValue = "mettles-site=" + proof.token;
  const fileAddress = `https://${domain}/.well-known/mettles.txt`;
  const active = proof.status === "proved";
  const notice = active && message === "missing" ? "This check found neither proof method. Two scheduled misses are needed before proof ends."
    : message === "missing" ? "We didn’t find the record or file. Check the name and value, then try again."
    : typeof message === "string" && Object.hasOwn(messages, message) ? messages[message] : null;
  const heading = active ? "Site proved" : proof.status === "expired" ? "The first checks ended"
    : proof.status === "lost" ? "Proof of control expired" : "Not found yet";
  return <SiteFrame workspaceId={workspaceId} used={sites.length}>
    <a className="back-to-sites" href={back ?? root}>{back ? "Back to your form" : "Back to your site"}</a>
    <h1>Prove you control {domain}</h1>
    <p className="site-intro">We send test leads only to sites whose owner has agreed. Add either the DNS record or the file.</p>
    {notice && <p className="watch-notice" role="status">{notice}</p>}
    <div className="proof-columns">
      <div className="proof-methods">
        <section className="proof-method">
          <h2>Add this DNS record</h2>
          <dl className="proof-values">
            <div><dt>Type</dt><dd><code>TXT</code></dd></div>
            <div><dt>Name</dt><dd><code>_mettles</code></dd></div>
            <div><dt>Value</dt><dd><code>{dnsValue}</code></dd></div>
          </dl>
          <div className="proof-actions">
            <CopyText text={dnsValue} label="Copy value" />
            <form action={checkProofNow.bind(null, domain, back ? form : undefined)}><WatchButton variant="primary" busy="Checking…">Check now</WatchButton></form>
          </div>
          <p>New records can take up to an hour to show. We’ll keep checking and email you.</p>
        </section>
        <section className="proof-method">
          <h2>Or upload a file</h2>
          <p>Put a file with this content at the address below.</p>
          <dl className="proof-values proof-file">
            <div><dt>Address</dt><dd><code>{fileAddress}</code></dd></div>
            <div><dt>Content</dt><dd><code>{proof.token}</code></dd></div>
          </dl>
          <div className="proof-actions">
            <CopyText text={fileAddress} label="Copy address" variant="outline" />
            <CopyText text={proof.token} label="Copy content" variant="outline" />
          </div>
        </section>
      </div>
      <Panel className="proof-state" tone={active ? "tint" : undefined}>
        <h2><span className={`watch-mark ${active ? "good" : "quiet"}`} aria-hidden="true">{active ? "✓" : "–"}</span>{heading}</h2>
        {active && <p>We found your {proof.method === "file" ? "verification file" : "DNS record"}. Forms can be tested here.</p>}
        {proof.status === "lost" && <p>Form tests are paused. Restore the record or file and check again.</p>}
        {proof.status === "expired" && <p>Check now to start another round of checks.</p>}
        <p>{proof.lastCheckedAt ? `Last checked ${dateTime(proof.lastCheckedAt, workspace.timeZone)}. ` : ""}
          Leave your proof in place. We check it again from time to time.</p>
      </Panel>
    </div>
  </SiteFrame>;
}

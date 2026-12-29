import type { MailPart } from "@mettles/checks/mail";
import { Panel } from "@mettles/ui";
import type { ReactNode } from "react";
import { CopyText } from "./result-actions";

const partsText: Record<string, readonly [string, string]> = {
  v: ["It's a DMARC record", "Receivers look for the version first."],
  "dkim-version": ["It's a DKIM key", "The version identifies the public key record."],
  "name-server": ["Name server", "This server is listed as a source for the domain's records."],
  version: ["It's an SPF record", "The rest lists which services can send as you."],
  include: ["Look at another policy", "This includes the senders that policy approves."],
  all_allow: ["Allow other senders", "Receivers are told that unlisted senders can also send."],
  all_reject: ["Reject other senders", "Unlisted senders should fail SPF."],
  all_softfail: ["Others look suspicious", "Receivers may still accept them."],
  all_neutral: ["No decision on other senders", "Receivers get no SPF instruction for unlisted senders."],
  p: ["Policy", "This controls what receivers do with mail that fails DMARC."],
  sp: ["Subdomain policy", "This sets the policy for subdomains that have no policy of their own."],
  rua: ["Send me reports", "Use a mailbox that exists."],
  exchange: ["Mail server", "The number is the priority. Smaller numbers are tried first."],
  redirect: ["Use another policy", "This points to a separate SPF policy."],
};

export function RecordStrip({ parts, important }: { parts: readonly MailPart[]; important?: string }) {
  if (!parts.length) return null;
  return (
    <div className="record-block">
      <h3>What each part means</h3>
      <div className="record-strip">
        {parts.map(({ code, value }, index) => {
          const [name, purpose] = partsText[code] ?? ["Published value", "This is part of the record we found."];
          return (
            <div className="record-part" key={index}>
              <code className={code === important ? "record-key-part" : undefined}>{value}</code>
              <strong>{name}</strong><p>{purpose}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function Values({ rows }: { rows: ReadonlyArray<readonly [string, string]> }) {
  return <dl className="fix-values">{rows.map(([name, value]) => <div key={name}><dt>{name}</dt><dd><code>{value}</code></dd></div>)}</dl>;
}

export function Steps({ title = "How to fix it", steps }: { title?: string; steps: readonly string[] }) {
  return steps.length ? <div className="fix-steps"><h3>{title}</h3><ol>{steps.map(step => <li key={step}>{step}</li>)}</ol></div> : null;
}

export function ShareSteps({ title, steps, link, record }: { title: string; steps: readonly string[]; link?: string; record?: string }) {
  if (!steps.length) return null;
  const text = Buffer.from([title, "", ...steps.map((step, index) => `${index + 1}. ${step}`), ...(record ? ["", record] : []), ...(link ? ["", link] : [])].join("\n")).toString("utf8");
  const subject = Buffer.from(title).toString("utf8");
  const href = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`;
  return (
    <details className="share-steps">
      <summary className="button button-outline">Send these steps to someone</summary>
      <div><CopyText text={text} label="Copy steps" /><a className="button button-outline" href={href}>Open email</a></div>
    </details>
  );
}

export function FixBox({ title, why, children }: { title: string; why: string; children?: ReactNode }) {
  return <Panel tone="alert" className="fix-box">
    <div className="detail-heading"><span aria-hidden="true" className="detail-mark mark-problem">!</span><div><h2>{title}</h2><p>{why}</p></div></div>
    {children}
  </Panel>;
}

export function FindingRow({ title, why, status, children }: { title: string; why: string; status: string; children?: ReactNode }) {
  const icon = status === "pass" ? "✓" : "−";
  const label = status === "pass" ? "Passed" : status === "advice" ? "Could be better" : status === "unknown" ? "Couldn't be checked" : "Not checked";
  return (
    <section className="finding-row">
      <span className={`detail-mark mark-${status}`} aria-hidden="true">{icon}</span>
      <div><h2>{title}{!title.toLowerCase().includes(label.toLowerCase()) && <span className="visually-hidden"> {label}</span>}</h2><p>{why}</p>{children}</div>
    </section>
  );
}

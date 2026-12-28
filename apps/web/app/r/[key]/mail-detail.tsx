import type { MailFinding } from "@mettles/checks/mail";
import type { ResultPart, ResultView } from "@mettles/core/results";
import { env } from "@mettles/core/providers";
import { words } from "./copy";
import { FindingRow, FixBox, RecordStrip, ShareSteps, Steps, Values } from "./fix-components";
import { CopyText, Recheck } from "./result-actions";
import { ResultFrame } from "./result-frame";

const labels = { spf: "SPF", mx: "MX", dmarc: "DMARC", dkim: "DKIM" };

function mailParts(finding: MailFinding) {
  return finding.parts.length ? finding.parts.map(part => finding.kind === "dkim" && part.code === "v" ? { ...part, code: "dkim-version" } : part)
    : finding.raw.map(value => ({ code: "raw", value }));
}

export function MailDetail({ result, keyValue, part, findings }: {
  result: ResultView; keyValue: string; part: ResultPart; findings: MailFinding[];
}) {
  const problems = findings.filter(finding => finding.status === "problem");
  const passed = findings.filter(finding => finding.status === "pass").map(finding => labels[finding.kind]);
  const selectorMissing = findings.some(finding => finding.code === "dkim_needs_selector");
  const providerPart = result.parts.find(item => item.tool === "domain")?.value;
  const provider = providerPart?.tool === "domain" ? providerPart.data.dnsProvider ?? "your DNS provider" : "your DNS provider";
  const share = new URL(`/r/${keyValue}/mail`, env().WEB_URL).href;
  const heading = problems.length === 1 && problems[0]?.code === "dmarc_missing" ? "One thing to fix: there's no DMARC record"
    : problems.length ? `${problems.length} ${problems.length === 1 ? "mail record needs" : "mail records need"} fixing`
    : findings.some(finding => finding.status === "unknown") || !findings.length ? "Some mail records couldn't be checked" : "No mail problems found";
  const description = [
    passed.length ? `${new Intl.ListFormat("en").format(passed)} passed.` : "",
    selectorMissing ? "DKIM hasn't been checked yet because we need your selector." : "",
  ].filter(Boolean).join(" ") || "We checked the mail records this domain publishes.";

  return (
    <ResultFrame result={result} resultKey={keyValue} active="mail" heading={heading} description={description}>
      {!findings.length && <FindingRow title="Mail couldn't be checked" why="We couldn't finish this check. Try it again." status="unknown">
        <Recheck keyValue={keyValue} tool="mail" />
      </FindingRow>}
      {problems.map(finding => {
        const copy = words(finding.code);
        const suggested = finding.code === "dmarc_missing" ? `v=DMARC1; p=none; rua=mailto:dmarc@${result.domain}` : undefined;
        const steps = [`Sign in to ${provider}.`, ...(copy.steps ?? [])];
        const record = suggested ? `Type: TXT\nName: _dmarc\nValue: ${suggested}` : undefined;
        const parts = suggested ? [
          { code: "v", value: "v=DMARC1;" }, { code: "p", value: "p=none;" }, { code: "rua", value: `rua=mailto:dmarc@${result.domain}` },
        ] : mailParts(finding);
        return (
          <FixBox key={finding.kind} title={copy.title} why={copy.why}>
            {finding.inheritedFrom && <p>Policy inherited from <code>{finding.inheritedFrom}</code>.</p>}
            {finding.code === "spf_lookup_limit" && finding.lookups !== undefined && <p>
              SPF uses {finding.lookupsAtLeast ? "at least " : ""}{finding.lookups} DNS lookups. The limit is 10.
            </p>}
            <Steps title={suggested ? "How to add it" : "How to fix it"} steps={steps} />
            {suggested && <Values rows={[["Type", "TXT"], ["Name", "_dmarc"], ["Value", suggested]]} />}
            <div className="fix-actions">
              {suggested && <CopyText text={suggested} label="Copy value" />}
              <Recheck keyValue={keyValue} primary tool="mail" />
              <ShareSteps title={copy.title} steps={steps} record={record} link={share} />
            </div>
            <p className="detail-note">New records can take up to an hour to show.</p>
            <RecordStrip parts={parts} important={suggested ? "p" : undefined} />
          </FixBox>
        );
      })}
      {findings.filter(finding => finding.status !== "problem").map(finding => {
        const copy = words(finding.code);
        const title = finding.status === "pass" ? (finding.code === "mx_no_mail" ? copy.title : `${labels[finding.kind]}: passed`) : copy.title;
        const why = finding.kind === "spf" && finding.status === "pass" && finding.lookups !== undefined
          ? `One valid record, using ${finding.lookups} of the 10 allowed DNS lookups.` : copy.why;
        return (
          <FindingRow key={finding.kind} title={title} why={why} status={finding.status}>
            {finding.inheritedFrom && <p>Policy inherited from <code>{finding.inheritedFrom}</code>.</p>}
            {finding.kind === "spf" && <RecordStrip parts={mailParts(finding)} />}
            {finding.kind === "mx" && finding.raw.length > 0 && <ul className="detail-values">{finding.raw.map((line, index) => <li key={index}><code>{line}</code></li>)}</ul>}
            {finding.status === "advice" && copy.steps && <Steps steps={copy.steps} />}
            {finding.kind !== "dkim" && finding.status === "unknown" && <Recheck keyValue={keyValue} tool="mail" />}
            {finding.kind === "dkim" && <Recheck keyValue={keyValue} tool="mail" selector={part.selector} />}
          </FindingRow>
        );
      })}
      {!findings.some(finding => finding.kind === "dkim" && finding.status !== "problem") && (
        <section className="finding-row"><div><h2>DKIM selector</h2><Recheck keyValue={keyValue} tool="mail" selector={part.selector} /></div></section>
      )}
    </ResultFrame>
  );
}

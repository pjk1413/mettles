import type { DomainFinding, DomainResult } from "@mettles/checks/domain-check";
import type { ResultView } from "@mettles/core/results";
import { env } from "@mettles/core/providers";
import { words } from "./copy";
import { FindingRow, FixBox, RecordStrip, ShareSteps, Steps } from "./fix-components";
import { Recheck } from "./result-actions";
import { ResultFrame } from "./result-frame";

function Observations({ data, kind }: { data: DomainResult; kind: DomainFinding["kind"] }) {
  if (kind === "name_servers" && data.records.NS?.length) {
    return <ul className="detail-values">{data.records.NS.map(name => <li key={name}><code>{name}</code></li>)}</ul>;
  }
  if (kind === "redirects" && data.hops.length) {
    return <ol className="redirect-list">
      <li><code>{data.hops[0]?.from}</code><strong>Someone types this</strong></li>
      {data.hops.map((hop, index) => <li key={index}>
        <code>{hop.to}</code><strong>{data.finalUrl && index === data.hops.length - 1 ? "They land here"
          : hop.from.startsWith("http:") && hop.to.startsWith("https:") ? "It switches to HTTPS" : "The address redirects"}</strong>
      </li>)}
    </ol>;
  }
  if (kind === "availability" && data.statusCode !== null) return <p>HTTP {data.statusCode}. The request took {data.elapsedMs} ms from one location.</p>;
  return null;
}

export function DomainDetail({ result, keyValue, data }: { result: ResultView; keyValue: string; data: DomainResult | undefined }) {
  const problems = data?.findings.filter(finding => finding.status === "problem").length ?? 0;
  const incomplete = !data || data.findings.some(finding => finding.status === "unknown");
  const heading = problems ? `${problems} ${problems === 1 ? "domain problem to fix" : "domain problems to fix"}`
    : incomplete ? "Some domain checks couldn't finish" : "The domain side is working";
  const detail = problems || incomplete ? "We looked at the name servers, certificate, redirects and availability."
    : "DNS answers, the certificate is valid and visitors end up in the right place.";
  const share = new URL(`/r/${keyValue}/domain`, env().WEB_URL).href;

  return (
    <ResultFrame result={result} resultKey={keyValue} active="domain" heading={heading} description={detail}>
      {!data && <FindingRow title="The domain couldn't be checked" why="We couldn't finish this check." status="unknown">
        <Recheck keyValue={keyValue} tool="domain" />
      </FindingRow>}
      {data?.findings.map(finding => {
        const copy = words(finding.code);
        if (finding.status === "problem") {
          const steps = [...(copy.steps ?? [])];
          if (finding.kind === "name_servers" || finding.code === "no_address") steps.unshift(`Sign in to ${data.dnsProvider ?? "your DNS provider"}.`);
          return <FixBox key={finding.kind} title={copy.title} why={copy.why}>
            {finding.kind === "name_servers" && <RecordStrip parts={(data.records.NS ?? []).map(value => ({ value, code: "name-server" }))} />}
            {finding.kind !== "name_servers" && <Observations data={data} kind={finding.kind} />}
            <Steps steps={steps} />
            <div className="fix-actions"><Recheck keyValue={keyValue} tool="domain" primary /><ShareSteps title={copy.title} steps={steps} link={share} /></div>
          </FixBox>;
        }
        const certificate = finding.kind === "certificate" && data.certificate;
        const expiry = certificate ? new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(certificate.validTo)) : null;
        const why = expiry && finding.status === "pass" ? `It covers ${certificate && certificate.names.join(", ") || result.domain} and is valid until ${expiry}.` : copy.why;
        return <FindingRow key={finding.kind} title={copy.title} why={why} status={finding.status}>
          <Observations data={data} kind={finding.kind} />
          {finding.status === "advice" && copy.steps && <Steps steps={copy.steps} />}
          {finding.status === "unknown" && <Recheck keyValue={keyValue} tool="domain" />}
        </FindingRow>;
      })}
    </ResultFrame>
  );
}

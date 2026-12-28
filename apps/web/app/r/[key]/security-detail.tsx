import type { SecurityResult } from "@mettles/checks/security";
import type { ResultView } from "@mettles/core/results";
import { env } from "@mettles/core/providers";
import { words } from "./copy";
import { headerReasons, headerTitles } from "./copy/web";
import { FindingRow, FixBox, ShareSteps, Steps } from "./fix-components";
import { CopyText, Recheck } from "./result-actions";
import { ResultFrame } from "./result-frame";

const hsts = "Strict-Transport-Security: max-age=31536000";
const hstsWhy = "Without it, a first visit over plain HTTP can be tampered with before the redirect.";

export function SecurityDetail({ result, keyValue, data }: { result: ResultView; keyValue: string; data: SecurityResult | undefined }) {
  const headers = data?.findings ?? [];
  const missing = headers.filter(finding => finding.status === "problem");
  const present = headers.filter(finding => finding.status !== "problem");
  const framing = present.findIndex(finding => finding.name === "frame-protection");
  const permissions = present.findIndex(finding => finding.name === "permissions-policy");
  if (framing >= 0 && permissions >= 0 && framing > permissions) present.splice(permissions, 0, ...present.splice(framing, 1));
  const unknown = !data || data.status === "unknown";
  const copy = words(data?.code ?? "security_page_unavailable");
  const heading = unknown ? copy.title : missing.length === 1 ? "One security header is missing"
    : missing.length ? `${missing.length} security headers are missing`
    : data?.status === "advice" ? "Some security headers could be stronger" : "All six security protections are in place";
  const detail = unknown ? copy.why : present.length === 5 ? "Five of the six headers we look for are in place."
    : `${present.length} of the six headers we look for are in place.`;
  const share = new URL(`/r/${keyValue}/security`, env().WEB_URL).href;

  return (
    <ResultFrame result={result} resultKey={keyValue} active="security" heading={heading} description={detail}>
      {unknown && <FindingRow title={copy.title} why={copy.why} status="unknown"><Recheck keyValue={keyValue} tool="security" /></FindingRow>}
      {missing.map(finding => {
        const title = `${headerTitles[finding.name]}: missing`;
        const isHsts = finding.name === "strict-transport-security";
        const wording = words(finding.code);
        const steps = isHsts ? ["Confirm that every page works over HTTPS.", "Set the Strict-Transport-Security header on HTTPS responses."] : wording.steps ?? [];
        return (
          <FixBox key={finding.name} title={title} why={isHsts ? hstsWhy : wording.why}>
            {isHsts ? <div className="record-block">
              <h3>Add this header, and what it means</h3>
              <div className="record-strip">
                <div className="record-part"><code>Strict-Transport-Security:</code><strong>Always use HTTPS</strong><p>Browsers stop trying the insecure address.</p></div>
                <div className="record-part"><code className="record-key-part">max-age=31536000</code><strong>Remember for a year</strong><p>The number is in seconds.</p></div>
              </div>
            </div> : <Steps steps={steps} />}
            <div className="fix-actions">
              {isHsts && <CopyText text={hsts} label="Copy header" />}
              <Recheck keyValue={keyValue} tool="security" primary />
              <ShareSteps title={title} steps={steps} link={share} record={isHsts ? hsts : undefined} />
            </div>
            {isHsts && <p><strong>Before you add it:</strong> make sure every page works over HTTPS. Browsers will refuse the insecure version until the time runs out.</p>}
          </FixBox>
        );
      })}
      {!!present.length && <h2 className="detail-section-heading">In place</h2>}
      {present.map(finding => {
        const advice = finding.status === "advice" ? words(finding.code) : undefined;
        return <FindingRow key={finding.name} title={headerTitles[finding.name] ?? finding.name} status={finding.status}
          why={advice?.why ?? headerReasons[finding.name]!}>
          {advice?.steps && <Steps steps={advice.steps} />}
        </FindingRow>;
      })}
    </ResultFrame>
  );
}

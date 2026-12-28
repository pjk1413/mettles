import type { LinksResult } from "@mettles/checks/links";
import type { ResultView } from "@mettles/core/results";
import { env } from "@mettles/core/providers";
import { PlainTable } from "@mettles/ui";
import { words } from "./copy";
import { FindingRow, FixBox, ShareSteps, Steps, Values } from "./fix-components";
import { Recheck } from "./result-actions";
import { ResultFrame } from "./result-frame";

export function LinksDetail({ result, keyValue, data }: { result: ResultView; keyValue: string; data: LinksResult | undefined }) {
  const links = data?.links ?? [];
  const problems = links.filter(link => link.status === "problem");
  const unknown = links.filter(link => link.status === "unknown");
  const works = links.length - problems.length - unknown.length;
  const copy = words(data?.code ?? "links_page_unavailable");
  const heading = problems.length ? `${problems.length} of ${links.length} links on the home page ${problems.length === 1 ? "is" : "are"} broken`
    : links.length === 0 ? copy.title : works === 0 ? "The links couldn't be checked"
    : unknown.length ? "No broken links among those we could check" : "No broken links found";
  const description = links.length && unknown.length === links.length ? "The checker couldn't verify any of the eligible links."
    : links.length ? `${works} work.${unknown.length ? ` ${unknown.length} couldn't be checked.` : ""}` : copy.why;
  const share = new URL(`/r/${keyValue}/links`, env().WEB_URL).href;

  return (
    <ResultFrame result={result} resultKey={keyValue} active="links" heading={heading} description={description}>
      {data?.pageTitle && <p className="page-title">Page checked: <strong>{data.pageTitle}</strong></p>}
      {data?.limited && <p>We checked the first 200 eligible links on this page.</p>}
      {!links.length && data?.status !== "pass" && <FindingRow title={copy.title} why={copy.why} status="unknown">
        <Recheck keyValue={keyValue} tool="links" />
      </FindingRow>}
      {problems.map(link => {
        const finding = words(link.code);
        const subject = link.text ? `"${link.text}"` : "This link";
        const title = finding.title.replace(/^The link/, subject);
        const steps = finding.steps ?? [];
        return (
          <FixBox key={link.url} title={title} why={finding.why}>
            <Values rows={[["Goes to", link.finalUrl ?? link.url], ["Answer", link.statusCode === null ? "No address" : String(link.statusCode)]]} />
            <Steps steps={steps} />
            <div className="fix-actions"><Recheck keyValue={keyValue} tool="links" /><ShareSteps title={title} steps={steps} link={share} /></div>
          </FixBox>
        );
      })}
      {!!unknown.length && <section className="unknown-links">
        <h2>Couldn&apos;t be checked</h2>
        <PlainTable label="Links that couldn't be checked" columns={["Link text", "Goes to", "Why"]} rows={unknown.map(link => [
          link.text || link.url, <code key={link.url}>{link.finalUrl ?? link.url}</code>, words(link.code).why,
        ])} />
        <p>Open these links yourself. They may work fine for visitors.</p>
      </section>}
    </ResultFrame>
  );
}

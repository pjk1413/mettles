import { lookupResult, runResultPart, toolSchema } from "@mettles/core/results";
import { ButtonLink } from "@mettles/ui";
import { notFound, redirect } from "next/navigation";
import { Advance } from "../advance";
import { DomainDetail } from "../domain-detail";
import { LinksDetail } from "../links-detail";
import { MailDetail } from "../mail-detail";
import { ResultFrame } from "../result-frame";
import { SecurityDetail } from "../security-detail";
import { toolTitles } from "../summary-data";

export default async function ToolPage({ params, searchParams }: {
  params: Promise<{ key: string; tool: string }>;
  searchParams: Promise<{ advance?: string }>;
}) {
  const { key, tool: input } = await params;
  const tool = toolSchema.safeParse(input);
  if (!tool.success) notFound();
  const path = `/r/${key}/${tool.data}`;
  const { advance } = await searchParams;
  if (advance === "1") await runResultPart(key, tool.data);
  const found = await lookupResult(key);
  if (found.state !== "ready") notFound();
  const { result } = found;
  const part = result.parts.find(candidate => candidate.tool === tool.data);
  if (!part) notFound();
  if (part.status !== "done") {
    return <ResultFrame result={result} resultKey={key} active={tool.data} heading={`Checking ${toolTitles[tool.data].toLowerCase()}`} description="This result opens when the check finishes.">
      <Advance resultKey={key} pending={[tool.data]} />
      <noscript><meta httpEquiv="refresh" content={`2;url=${path}?advance=1`} /></noscript>
      <ButtonLink href={`/r/${key}`}>See progress</ButtonLink>
    </ResultFrame>;
  }
  if (advance === "1") redirect(path);
  const value = part.value;
  switch (tool.data) {
    case "mail": return <MailDetail result={result} keyValue={key} part={part} findings={value?.tool === "mail" ? value.data.findings : []} />;
    case "domain": return <DomainDetail result={result} keyValue={key} data={value?.tool === "domain" ? value.data : undefined} />;
    case "links": return <LinksDetail result={result} keyValue={key} data={value?.tool === "links" ? value.data : undefined} />;
    case "security": return <SecurityDetail result={result} keyValue={key} data={value?.tool === "security" ? value.data : undefined} />;
  }
}

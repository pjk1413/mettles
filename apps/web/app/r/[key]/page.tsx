import { lookupResult, runResultPart } from "@mettles/core/results";
import { notFound, redirect } from "next/navigation";
import { Advance } from "./advance";
import { Checking } from "./checking";
import { CheckSummary } from "./summary";
import "./result.css";

export const metadata = { robots: { index: false, follow: false } };

export default async function ResultPage({ params, searchParams }: {
  params: Promise<{ key: string }>;
  searchParams: Promise<{ advance?: string; partial?: string }>;
}) {
  const { key } = await params;
  const query = await searchParams;
  let lookup = await lookupResult(key);
  if (lookup.state !== "ready") notFound();
  if (query.advance === "1") {
    await runResultPart(key);
    lookup = await lookupResult(key);
    if (lookup.state !== "ready") notFound();
  }
  const { result } = lookup;
  const pending = result.parts.filter(part => part.status !== "done").map(part => part.tool);
  const path = `/r/${key}`;
  if (!pending.length && query.advance === "1" && query.partial !== "1") redirect(path);
  return (
    <>
      {pending.length > 0 && <>
        <Advance resultKey={key} pending={pending} />
        <noscript><meta httpEquiv="refresh" content={`2;url=${path}?advance=1${query.partial === "1" ? "&partial=1" : ""}`} /></noscript>
      </>}
      {pending.length && query.partial !== "1" ? <Checking result={result} resultKey={key} />
        : <CheckSummary result={result} resultKey={key} partial={pending.length > 0} />}
    </>
  );
}

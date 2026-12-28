"use server";

import { mailInput } from "@mettles/checks/mail";
import { visitorAddress } from "@mettles/core/limits";
import { lookupResult, recheckResultPart, toolSchema, type ResultTool } from "@mettles/core/results";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { reportError } from "../../../instrumentation-node";
import { waitText } from "../../check-copy";

export type RecheckState = { selector?: string; error?: string };

export async function recheckAction(key: string, tool: ResultTool, _state: RecheckState, form: FormData): Promise<RecheckState> {
  if (!toolSchema.safeParse(tool).success) notFound();
  const existing = await lookupResult(key);
  if (existing.state !== "ready") notFound();
  const raw = form.get("selector");
  let selector: string | undefined;
  if (raw !== null) {
    const validated = mailInput.safeParse({ domain: existing.result.domain, selector: raw });
    if (!validated.success) return { selector: typeof raw === "string" ? raw.slice(0, 253) : "", error: "Enter a valid DKIM selector." };
    selector = validated.data.selector;
  }
  let outcome;
  try {
    outcome = await recheckResultPart(key, tool, visitorAddress((await headers()).get("x-forwarded-for")), selector);
  } catch (error) {
    reportError(error, "POST");
    return { selector, error: "We couldn't start another check. Try again." };
  }
  if (outcome.state === "missing") notFound();
  if (outcome.state === "off") return { selector, error: "Free checks are paused. Earlier results still work." };
  if (outcome.state === "limited") return { selector, error: `You can run more in ${waitText(outcome.retrySeconds)}.` };
  redirect(`/r/${key}/${tool}`);
}

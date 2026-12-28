"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { reportError } from "../instrumentation-node";
import { requestFreeCheck } from "./free-check";

export type FreeCheckState = { domain?: string; error?: "invalid" | "limited" | "off"; seconds?: number };

export async function submitFreeCheck(_state: FreeCheckState, form: FormData): Promise<FreeCheckState> {
  const raw = form.get("domain");
  const domain = typeof raw === "string" ? raw : "";
  let result;
  try {
    result = await requestFreeCheck(domain, await headers());
  } catch (error) {
    reportError(error, "POST");
    redirect("/unavailable");
  }
  if (result.state === "started") {
    const detail = form.get("destination") === "mail" ? "/mail" : "";
    redirect(`/r/${result.key}${detail}`);
  }
  return { domain: domain.slice(0, 250), error: result.state, seconds: result.state === "limited" ? result.retrySeconds : undefined };
}

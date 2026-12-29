import type { checkCertificate, checkWeb, readDns } from "@mettles/checks/domain-check";
import type { FormPageInput, FormPageResult, FormSubmitInput, FormSubmitResult } from "@mettles/checks/forms";
import type { ProofResult } from "@mettles/checks/proof";
import type { CheckPayloads } from "../types";
import { env } from "./env";

type Payloads = CheckPayloads & {
  "watch-records": Awaited<ReturnType<typeof readDns>>;
  "watch-web": Awaited<ReturnType<typeof checkWeb>>;
  "watch-certificate": Awaited<ReturnType<typeof checkCertificate>>;
  webhook: { httpStatus: number } | { reason: string };
  proof: ProofResult;
  "form-inspect": FormPageResult;
  "form-submit": FormSubmitResult;
};

type WebhookPost = { url: string; body: string; timestamp: string; signature: string };

async function checkerIdentity(audience: string): Promise<string> {
  const url = new URL("http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/identity");
  url.searchParams.set("audience", audience);
  const identity = await fetch(url, {
    headers: { "metadata-flavor": "Google" }, redirect: "error", signal: AbortSignal.timeout(3000),
  });
  if (!identity.ok) throw new Error("Checker identity unavailable.");
  return identity.text();
}

async function sendCheck<T extends keyof Payloads>(
  tool: T, body: { domain: string; selector?: string; token?: string } | { url: string; skip?: string[] } | WebhookPost | FormSubmitInput, timeout = 65_000,
) {
  const settings = env();
  const headers = new Headers({ "content-type": "application/json", "x-checker-token": settings.CHECKER_TOKEN });
  if (settings.NODE_ENV === "production" && settings.CHECKER_AUDIENCE) {
    headers.set("authorization", `Bearer ${await checkerIdentity(settings.CHECKER_AUDIENCE)}`);
  }
  const response = await fetch(new URL(`/run/${tool}`, settings.CHECKER_URL), {
    method: "POST", cache: "no-store", headers, body: JSON.stringify(body), redirect: "error", signal: AbortSignal.timeout(timeout),
  });
  if (!response.ok) throw new Error("The checker did not finish.");
  return await response.json() as Payloads[T];
}

export function callChecker<T extends keyof Payloads>(tool: T, domain: string, selector?: string): Promise<Payloads[T]> {
  const body = tool === "mail" ? { domain, selector } : (tool === "domain" || tool.startsWith("watch-")) ? { domain }
    : { url: `${tool === "security" ? "https" : "http"}://${domain}/` };
  return sendCheck(tool, body);
}

export function checkLinkPage(url: string, skip: string[]) {
  return sendCheck("links", { url, skip });
}

export function postWebhook(payload: WebhookPost) {
  return sendCheck("webhook", payload, 25_000);
}

export function readSiteProof(domain: string, token: string) {
  return sendCheck("proof", { domain, token });
}

export function readFormPage(input: FormPageInput) {
  return sendCheck("form-inspect", input);
}

export function sendFormTest(input: FormSubmitInput) {
  return sendCheck("form-submit", input);
}

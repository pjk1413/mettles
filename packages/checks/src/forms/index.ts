import { now } from "@mettles/base";
import { networkLimits, type Network, type WebResponse } from "../net";
import { within } from "../net/limits";
import { safeReadPath } from "../net/read-path";
import { parseForms } from "./parse";
import type { FormPageInput, FormPageResult, FormSubmitInput, FormSubmitResult } from "./types";

export { formPageInput, formSubmitInput, markedMessage, type FormChoice, type FormPageInput, type FormPageResult, type FormSubmitInput, type FormSubmitResult } from "./types";

function requestPage({ domain, url }: FormPageInput, network: Network, signal?: AbortSignal) {
  return network.request(url, {
    signal, allowUrl: address => address.hostname.replace(/\.$/u, "") === domain && safeReadPath(address),
  });
}

export async function inspectForms(input: FormPageInput, network: Network, signal?: AbortSignal): Promise<FormPageResult> {
  const result = await requestPage(input, network, signal);
  if (!result.ok || result.value.status < 200 || result.value.status >= 300) {
    return { state: "unavailable", reason: "We couldn’t load the form page." };
  }
  const forms = parseForms(result.value.body.toString("utf8"), new URL(result.value.url))
    .map(({ index, label, reason, fingerprint, fields }) => ({
      index, label, reason, fingerprint,
      fields: fields.filter(field => field.kind !== "hidden").map(({ label: fieldLabel, kind, value }) => ({ label: fieldLabel, kind, value })),
    }));
  return forms.length ? { state: "read", forms } : { state: "unavailable", reason: "We couldn’t find an ordinary HTML form." };
}

function cookieHeader(page: WebResponse, target: URL) {
  const source = new URL(page.url);
  if (target.hostname !== source.hostname) return undefined;
  const matches = new Map<string, string>();
  for (const raw of page.headers["set-cookie"] ?? []) {
    const [first, ...extra] = raw.split(";");
    const [name, value] = (first ?? "").trim().split(/=(.*)/su, 2);
    if (!name || value === undefined) continue;
    const attributes = new Map(extra.map(item => {
      const [key, attribute = ""] = item.trim().split(/=(.*)/su, 2);
      return [key!.toLowerCase(), attribute] as const;
    }));
    if (attributes.has("secure") && target.protocol !== "https:") continue;
    const host = attributes.get("domain")?.toLowerCase().replace(/^\./u, "");
    if (host && (host !== source.hostname && !source.hostname.endsWith(`.${host}`))) continue;
    const base = source.pathname.slice(0, source.pathname.lastIndexOf("/")) || "/";
    const path = attributes.get("path") || base;
    if (target.pathname !== path && !target.pathname.startsWith(path.endsWith("/") ? path : path + "/")) continue;
    const maxAge = attributes.get("max-age");
    if (maxAge !== undefined ? Number(maxAge) <= 0 : Date.parse(attributes.get("expires") ?? "") <= now().getTime()) continue;
    matches.set(name, value);
  }
  const cookie = [...matches.entries()].map(([name, value]) => `${name}=${value}`).join("; ");
  return cookie && cookie.length <= 8192 ? cookie : undefined;
}

async function submit(input: FormSubmitInput, network: Network, signal: AbortSignal): Promise<FormSubmitResult> {
  const result = await requestPage(input, network, signal);
  if (!result.ok || result.value.status < 200 || result.value.status >= 300) {
    return { state: "unavailable", reason: "We couldn’t load the form page." };
  }
  const page = result.value;
  const form = parseForms(page.body.toString("utf8"), new URL(page.url))[input.index];
  if (!form?.target || !form.method || form.fingerprint !== input.fingerprint) {
    return { state: "unavailable", reason: form?.reason ?? "The form changed. Read it again before sending a test." };
  }
  const fields = form.fields.map(({ name, kind, value }) => [
    name, kind === "email" ? input.address : kind === "message" ? `${value}\n\nMettles test key: ${input.key}` : value,
  ]);
  const target = form.target;
  const cookie = cookieHeader(page, target);
  let body: Buffer | undefined;
  let contentType: string | undefined;
  if (form.method === "GET") {
    target.search = new URLSearchParams(fields).toString();
  } else if (form.encoding === "multipart") {
    const data = new FormData();
    for (const entry of fields) data.append(entry[0]!, entry[1]!);
    const encoded = new Response(data);
    body = Buffer.from(await encoded.arrayBuffer());
    contentType = encoded.headers.get("content-type")!;
  } else {
    body = Buffer.from(new URLSearchParams(fields).toString());
    contentType = "application/x-www-form-urlencoded";
  }
  if (body && body.length > 80_000) return { state: "unavailable", reason: "This form is too large to test." };
  const submitted = await network.submitForm(target.href, { method: form.method, body, contentType, cookie }, signal);
  if (!submitted.ok || submitted.value >= 500 || [401, 403, 408, 429].includes(submitted.value)) {
    return { state: "unavailable", reason: "We couldn’t confirm the submission." };
  }
  if (submitted.value < 200 || submitted.value >= 400) return { state: "rejected", reason: "The site didn’t accept the test lead." };
  return { state: "accepted", status: submitted.value };
}

export function submitCheckedForm(input: FormSubmitInput, network: Network, signal?: AbortSignal) {
  return within(signal, networkLimits.checkMs, scope => submit(input, network, scope)).catch(() => ({
    state: "unavailable" as const, reason: "The form test took too long.",
  }));
}

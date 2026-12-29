import { checkCertificate, checkDomain, checkWeb, domainInput, readDns } from "@mettles/checks/domain-check";
import { formPageInput, formSubmitInput, inspectForms, submitCheckedForm } from "@mettles/checks/forms";
import { checkLinks, linksInput } from "@mettles/checks/links";
import { checkMail, mailInput } from "@mettles/checks/mail";
import type { Network } from "@mettles/checks/net";
import { checkProof, proofInput } from "@mettles/checks/proof";
import { checkSecurity, securityInput } from "@mettles/checks/security";
import { z } from "zod";

type Route = (body: unknown, signal: AbortSignal) => Promise<{ status: number; body: unknown }>;

function checked<T>(schema: z.ZodType<T>, run: (input: T, signal: AbortSignal) => Promise<unknown>): Route {
  return async (body, signal) => {
    const parsed = schema.safeParse(body);
    if (!parsed.success) return { status: 400, body: { error: { code: "bad_input", message: parsed.error.issues[0]?.message } } };
    return { status: 200, body: await run(parsed.data, signal) };
  };
}

export function checkRoutes(network: Network): ReadonlyMap<string, Route> {
  return new Map([
    ["/run/webhook", checked(z.strictObject({
      url: z.string().min(1).max(2048),
      body: z.string().min(1).max(40_000).refine(body => Buffer.byteLength(body) <= 40_000),
      timestamp: z.string().regex(/^\d{1,12}$/u),
      signature: z.string().regex(/^sha256=[0-9a-f]{64}$/u),
    }), async ({ url, ...payload }, signal) => {
      const sent = await network.postWebhook(url, payload, signal);
      return sent.ok ? { httpStatus: sent.value } : { reason: sent.reason };
    })],
    ["/run/network", checked(z.strictObject({ url: z.string().min(1).max(2048) }), async ({ url }, signal) => {
      const check = await network.request(url, { method: "HEAD", signal });
      return check.ok ? { status: "reachable", httpStatus: check.value.status } : { status: "unknown", reason: check.reason };
    })],
    ["/run/mail", checked(mailInput, async (input, signal) => ({ findings: await checkMail(input, network.dns, signal) }))],
    ["/run/watch-records", checked(domainInput, ({ domain }, signal) => readDns(domain, network.dns, signal))],
    ["/run/watch-web", checked(domainInput, ({ domain }, signal) => checkWeb(domain, network, signal))],
    ["/run/watch-certificate", checked(domainInput, ({ domain }, signal) => checkCertificate(domain, network, signal))],
    ["/run/domain", checked(domainInput, (input, signal) => checkDomain(input, network, signal))],
    ["/run/links", checked(linksInput, (input, signal) => checkLinks(input, network, signal))],
    ["/run/form-inspect", checked(formPageInput, (input, signal) => inspectForms(input, network, signal))],
    ["/run/form-submit", checked(formSubmitInput, (input, signal) => submitCheckedForm(input, network, signal))],
    ["/run/proof", checked(proofInput, (input, signal) => checkProof(input, network, signal))],
    ["/run/security", checked(securityInput, (input, signal) => checkSecurity(input, network, signal))],
  ]);
}

import { networkLimits, type Network, type RedirectHop } from "../net";
import { within } from "../net/limits";
import { checkCertificate } from "./certificate";
import { checkAuthorities, readDns } from "./dns";
import { dnsProvider } from "./providers";
import type { DomainFinding, DomainInput, DomainResult } from "./types";

export { readDns, checkCertificate, dnsProvider };
export { domainInput, type DomainFinding, type DomainInput, type DomainResult } from "./types";

export async function checkWeb(domain: string, network: Network, signal: AbortSignal) {
  const hops: RedirectHop[] = [];
  const started = performance.now();
  const answer = await network.request(`http://${domain}/`, { method: "HEAD", signal, onRedirect: hop => hops.push(hop) });
  const elapsedMs = Math.round(performance.now() - started);
  const redirected = (status: DomainFinding["status"], code: string): DomainFinding => ({ kind: "redirects", status, code });
  const available = (status: DomainFinding["status"], code: string): DomainFinding => ({ kind: "availability", status, code });
  if (!answer.ok) {
    const reason = answer.reason;
    const redirects = reason === "redirect_loop" || reason === "redirect_limit"
      ? redirected("problem", reason)
      : redirected("unknown", "redirect_unavailable");
    const availability = reason === "connection_refused" || reason === "no_address"
      ? available("problem", reason)
      : available("unknown", reason === "timeout" ? "site_timeout" : "site_unavailable");
    return { redirects, availability, hops, finalUrl: null, statusCode: null, elapsedMs };
  }
  const { url: finalUrl, status: statusCode } = answer.value;
  const redirects = finalUrl.startsWith("https:") ? redirected("pass", "redirect_https") : redirected("problem", "redirect_insecure");
  let availability = available("unknown", "site_unavailable");
  if (statusCode >= 200 && statusCode < 400) availability = available("pass", "site_answered");
  else if (statusCode === 404 || statusCode >= 500) availability = available("problem", "site_http_error");
  else if ([401, 403, 429].includes(statusCode)) availability = available("unknown", "site_turned_away");
  return { redirects, availability, hops, finalUrl, statusCode, elapsedMs };
}

export function checkDomain({ domain }: DomainInput, network: Network, parent?: AbortSignal): Promise<DomainResult> {
  return within(parent, networkLimits.checkMs, async signal => {
    const dns = readDns(domain, network.dns, signal).then(async records => {
      const authorities = await checkAuthorities(domain, records.NS ?? [], network, signal);
      return { records, ...authorities };
    });
    const [dnsResult, tls, web] = await Promise.all([dns, checkCertificate(domain, network, signal), checkWeb(domain, network, signal)]);
    return {
      findings: [dnsResult.finding, tls.finding, web.redirects, web.availability],
      records: dnsResult.records,
      authorities: dnsResult.authorities,
      dnsProvider: dnsProvider(dnsResult.records.NS ?? []),
      certificate: tls.certificate,
      hops: web.hops,
      finalUrl: web.finalUrl,
      statusCode: web.statusCode,
      elapsedMs: web.elapsedMs,
    };
  });
}

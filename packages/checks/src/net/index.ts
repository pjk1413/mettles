import { getServers } from "node:dns";
import { isIP } from "node:net";
import { answersForName, dnsOwner } from "./answers";
import { dnsQuery } from "./dns";
import { NetworkError, result, within } from "./limits";
import { isPublicAddress, redirectUrl, targetName, webUrl } from "./target";
import { networkLimits, type DnsType, type FixtureNetwork, type Network, type RequestOptions, type ResolverAddress, type WebResponse } from "./types";
import { readBody, readCertificate, requestPinned } from "./web";

export { networkLimits, type DnsResponse, type DnsType, type FixtureNetwork, type FormPayload, type NetResult, type Network, type RedirectHop, type RequestOptions, type WebResponse } from "./types";

export function createNetwork({ fakeServices, fixture }: { fakeServices: "0" | "1"; fixture?: FixtureNetwork }): Network {
  const fake = fakeServices === "1";
  if (fixture && !fake) throw new Error("A fixture connector requires FAKE_SERVICES=1.");
  if (fixture?.nameServers.some(server => server.address !== "127.0.0.1")) throw new Error("Fixture DNS must use loopback.");
  const resolvers = fake
    ? (fixture?.nameServers ?? [])
    : getServers().filter(address => isIP(address) !== 0).map(address => ({ address, port: 53 }));
  const limits = { ...networkLimits, ...fixture?.timeouts };

  function resolve(name: string, type: DnsType, signal?: AbortSignal) {
    return dnsQuery(resolvers, limits.dnsMs, targetName(name, fake), type, signal);
  }

  async function approvedAddress(name: string, signal: AbortSignal): Promise<string> {
    const host = targetName(name, fake);
    const [v4, v6] = await Promise.all([resolve(host, "A", signal), resolve(host, "AAAA", signal)]);
    const answers = [...v4.answers, ...v6.answers];
    if (answers.some(answer => (answer.type === "A" || answer.type === "AAAA") && !isPublicAddress(answer.data))) throw new NetworkError("refused");
    const [address] = answersForName(host, answers).flatMap(answer =>
      answer.type === "A" || answer.type === "AAAA" ? [answer.data] : []);
    if (v4.rcode !== v6.rcode) throw new NetworkError("unavailable");
    if (!address) throw new NetworkError("no_address");
    return address;
  }

  async function pin(url: URL, signal: AbortSignal): Promise<ResolverAddress> {
    const address = await approvedAddress(url.hostname, signal);
    const https = url.protocol === "https:";
    if (fixture) return { address: "127.0.0.1", port: https ? fixture.httpsPort : fixture.httpPort };
    return { address, port: Number(url.port || (https ? 443 : 80)) };
  }

  async function fetchPage(
    input: string, { method = "GET", headersOnly, onRedirect, allowUrl, schedule }: RequestOptions, signal: AbortSignal,
  ): Promise<WebResponse> {
    let current = webUrl(input, fake);
    const seen = new Set<string>();
    const redirects: string[] = [];
    while (true) {
      if (seen.has(current.href)) throw new NetworkError("redirect_loop");
      seen.add(current.href);
      if (allowUrl && !allowUrl(current)) throw new NetworkError("skipped");
      const open = async () => {
        const destination = await pin(current, signal);
        return within(signal, limits.requestMs, async requestSignal => {
          const response = await requestPinned(current, destination, { method }, requestSignal, fixture?.ca);
          const status = response.statusCode!;
          const headers = response.headers;
          if ([301, 302, 303, 307, 308].includes(status) && headers.location) {
            response.destroy();
            return { location: headers.location, status };
          }
          if (method === "HEAD" || headersOnly) {
            response.destroy();
            return { value: { url: current.href, redirects, status, headers, body: Buffer.alloc(0) } };
          }
          const body = await readBody(response, limits.bytes, requestSignal);
          return { value: { url: current.href, redirects, status, headers, body } };
        });
      };
      const step = await (schedule ? schedule(dnsOwner(current.hostname), open) : open());
      if (step.value) return step.value;
      if (redirects.length >= limits.redirects) throw new NetworkError("redirect_limit");
      const next = redirectUrl(step.location, current, fake);
      onRedirect?.({ from: current.href, to: next.href, status: step.status });
      current = next;
      redirects.push(current.href);
    }
  }

  return {
    dns: (name, type, signal) => result(() => within(signal, limits.checkMs, scope => resolve(name, type, scope))),
    dnsAt: (server, name, type, signal) => result(() => within(signal, limits.checkMs, async scope => {
      const address = await approvedAddress(server, scope);
      const port = fixture ? fixture.authoritativePorts?.[address] : 53;
      if (port === undefined) throw new NetworkError("unavailable");
      const endpoint = { address: fixture ? "127.0.0.1" : address, port };
      return dnsQuery([endpoint], limits.dnsMs, targetName(name, fake), type, scope, false);
    })),
    request: (url, options = {}) =>
      result(() => within(options.signal, limits.checkMs, scope => fetchPage(url, options, scope))),
    postWebhook: (input, payload, signal) => result(() => within(signal, limits.checkMs, async scope => {
      const url = webUrl(input, fake);
      if (url.protocol !== "https:") throw new NetworkError("refused");
      const destination = await pin(url, scope);
      return within(scope, limits.requestMs, async requestSignal => {
        const response = await requestPinned(url, destination, { method: "POST", webhook: payload }, requestSignal, fixture?.ca);
        response.destroy();
        return response.statusCode!;
      });
    })),
    submitForm: (input, form, signal) => result(() => within(signal, limits.checkMs, async scope => {
      const url = webUrl(input, fake);
      const destination = await pin(url, scope);
      return within(scope, limits.requestMs, async requestSignal => {
        const response = await requestPinned(url, destination, { method: form.method, form }, requestSignal, fixture?.ca);
        response.destroy();
        return response.statusCode!;
      });
    })),
    certificate: (input, signal) => result(() => within(signal, limits.checkMs, async scope => {
      const url = webUrl(input, fake);
      if (url.protocol !== "https:") throw new NetworkError("refused");
      const destination = await pin(url, scope);
      return within(scope, limits.requestMs, requestSignal => readCertificate(url, destination, requestSignal, fixture?.ca));
    })),
  };
}

export { fixtureOptions } from "./loopback";

import { getServers } from "node:dns";
import { isIP } from "node:net";
import { answersForName } from "./answers";
import { dnsQuery } from "./dns";
import { NetworkError, result, within } from "./limits";
import { isPublicAddress, redirectUrl, targetName, webUrl } from "./target";
import { networkLimits, type DnsType, type FixtureNetwork, type Network, type ResolverAddress, type WebResponse } from "./types";
import { readBody, readCertificate, requestPinned } from "./web";

export { networkLimits, type DnsResponse, type DnsType, type FixtureNetwork, type NetResult, type Network, type WebResponse } from "./types";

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

  async function pin(url: URL, signal: AbortSignal): Promise<ResolverAddress> {
    const host = targetName(url.hostname, fake);
    const [v4, v6] = await Promise.all([resolve(host, "A", signal), resolve(host, "AAAA", signal)]);
    const answers = [...v4.answers, ...v6.answers];
    if (answers.some(answer => (answer.type === "A" || answer.type === "AAAA") && !isPublicAddress(answer.data))) throw new NetworkError("refused");
    const [address] = answersForName(host, answers).flatMap(answer =>
      answer.type === "A" || answer.type === "AAAA" ? [answer.data] : []);
    if (v4.rcode === "NXDOMAIN" || v6.rcode === "NXDOMAIN" || !address) throw new NetworkError("no_address");
    const https = url.protocol === "https:";
    if (fixture) return { address: "127.0.0.1", port: https ? fixture.httpsPort : fixture.httpPort };
    return { address, port: Number(url.port || (https ? 443 : 80)) };
  }

  async function fetchPage(input: string, method: "GET" | "HEAD", signal: AbortSignal): Promise<WebResponse> {
    let current = webUrl(input, fake);
    const seen = new Set<string>();
    const redirects: string[] = [];
    while (true) {
      if (seen.has(current.href)) throw new NetworkError("redirect_loop");
      seen.add(current.href);
      const destination = await pin(current, signal);
      const step = await within(signal, limits.requestMs, async (requestSignal) => {
        const response = await requestPinned(current, destination, method, requestSignal, fixture?.ca);
        const status = response.statusCode!;
        const headers = response.headers;
        if ([301, 302, 303, 307, 308].includes(status) && headers.location) {
          response.destroy();
          return { location: headers.location };
        }
        if (method === "HEAD") {
          response.destroy();
          return { value: { url: current.href, redirects, status, headers, body: Buffer.alloc(0) } };
        }
        const body = await readBody(response, limits.bytes, requestSignal);
        return { value: { url: current.href, redirects, status, headers, body } };
      });
      if (step.value) return step.value;
      if (redirects.length >= limits.redirects) throw new NetworkError("redirect_limit");
      current = redirectUrl(step.location, current, fake);
      redirects.push(current.href);
    }
  }

  return {
    dns: (name, type, signal) => result(() => within(signal, limits.checkMs, scope => resolve(name, type, scope))),
    request: (url, { method = "GET", signal } = {}) => result(() => within(signal, limits.checkMs, scope => fetchPage(url, method, scope))),
    certificate: (input, signal) => result(() => within(signal, limits.checkMs, async scope => {
      const url = webUrl(input, fake);
      if (url.protocol !== "https:") throw new NetworkError("refused");
      const destination = await pin(url, scope);
      return within(scope, limits.requestMs, requestSignal => readCertificate(url, destination, requestSignal, fixture?.ca));
    })),
  };
}

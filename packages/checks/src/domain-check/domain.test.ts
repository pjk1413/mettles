import { resetClock, setClock } from "@mettles/base";
import { X509Certificate } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from "vitest";
import { fixtureInternet } from "../../../../tests/fixtures/internet";
import { createNetwork, type Network } from "../net";
import { checkDomain, type DomainFinding } from "./index";
import { dnsProvider } from "./providers";

const alpha = "alpha.example";
const beta = "beta.example";
const dns1 = "ns1.alpha.example";
const dns2 = "ns2.alpha.example";
const dayMs = 86_400_000;

let fixture: Awaited<ReturnType<typeof fixtureInternet>>;
let network: Network;
beforeAll(async () => {
  fixture = await fixtureInternet();
  network = createNetwork({ fakeServices: "1", fixture: fixture.options });
});
beforeEach(() => fixture.reset());
afterEach(resetClock);
afterAll(async () => { await fixture?.close(); });

function status(findings: DomainFinding[], kind: DomainFinding["kind"]): string | undefined {
  return findings.find(finding => finding.kind === kind)?.status;
}

function delegate(serial1: number | null, serial2: number | null, agree = true) {
  const delegation = [dns1, dns2].map(data => ({ name: alpha, type: "NS" as const, data }));
  fixture.dns(alpha, "NS", call => ({
    answers: call.recursive || call.resolver === 0 || agree ? delegation : [delegation[1]!],
  }));
  fixture.dns(dns1, "A", { answers: [{ name: dns1, type: "A", data: "93.184.216.34" }] });
  fixture.dns(dns2, "A", { answers: [{ name: dns2, type: "A", data: "93.184.216.35" }] });
  for (const name of [dns1, dns2]) fixture.dns(name, "AAAA", { answers: [] });
  fixture.dns(alpha, "SOA", query => {
    const serial = query.resolver ? serial2 : serial1;
    return {
      answers: serial === null ? [] : [{
        name: alpha, type: "SOA", data: { mname: dns1, rname: "hostmaster.alpha.example", serial, refresh: 3600, retry: 600, expire: 7200, minimum: 60 },
      }],
    };
  });
}

it("passes a healthy domain and records values Watch can compare later", async () => {
  delegate(2026122801, 2026122801);
  fixture.dns(alpha, "TXT", { answers: [{ name: alpha, type: "TXT", data: [Buffer.from("site-verification="), Buffer.from("fixture")] }] });
  fixture.web(alpha, "/", { status: 301, headers: { location: `https://${beta}/` } });
  fixture.web(beta, "/", { status: 200 });
  const result = await checkDomain({ domain: alpha }, network);
  expect(result.findings.map(({ kind, status }) => [kind, status])).toEqual([
    ["name_servers", "pass"], ["certificate", "pass"], ["redirects", "pass"], ["availability", "pass"],
  ]);
  expect(result.records).toMatchObject({ A: ["93.184.216.34"], NS: [dns1, dns2], TXT: ["site-verification=fixture"] });
  expect(result.authorities.map(({ name, serial }) => [name, serial])).toEqual([[dns1, 2026122801], [dns2, 2026122801]]);
  expect(fixture.dnsCalls.filter(query => query.type === "SOA").map(({ resolver, recursive }) => [resolver, recursive])).toEqual([[0, false], [1, false]]);
  expect(result.certificate).toMatchObject({ issuer: alpha, names: [alpha, beta], validFrom: expect.any(String), validTo: expect.any(String) });
  expect(result.hops).toEqual([{ from: `http://${alpha}/`, to: `https://${beta}/`, status: 301 }]);
  expect(result.finalUrl).toBe(`https://${beta}/`);
  expect(result.statusCode).toBe(200);
  expect(result.elapsedMs).toBeGreaterThanOrEqual(0);
});

it("uses matching authoritative records if no serials are available", async () => {
  delegate(null, null);
  const result = await checkDomain({ domain: alpha }, network);
  expect(status(result.findings, "name_servers")).toBe("pass");
  expect(result.authorities.every(authority => authority.records?.NS?.length === 2)).toBe(true);
});

it("reports disagreeing authoritative records as a problem", async () => {
  delegate(1, 2, false);
  const result = await checkDomain({ domain: alpha }, network);
  expect(result.findings[0]).toEqual({ kind: "name_servers", status: "problem", code: "dns_disagree" });
});

it("preserves distinct UTF-8 TXT values in snapshots and authoritative comparisons", async () => {
  delegate(null, null);
  fixture.dns(alpha, "TXT", query => ({
    answers: [{ name: alpha, type: "TXT", data: [Buffer.from(query.resolver === 0 ? "key=é" : "key=ü")] }],
  }));
  const result = await checkDomain({ domain: alpha }, network);
  expect(result.records.TXT).toEqual(["key=é"]);
  expect(result.authorities.map(server => server.records?.TXT)).toEqual([["key=é"], ["key=ü"]]);
  expect(result.findings[0]).toMatchObject({ status: "problem", code: "dns_disagree" });
});

it("marks TXT unknown when its bytes cannot be represented as UTF-8", async () => {
  delegate(null, null);
  fixture.dns(alpha, "TXT", { answers: [{ name: alpha, type: "TXT", data: [Buffer.from([255])] }] });
  const result = await checkDomain({ domain: alpha }, network);
  expect(result.records.TXT).toBeNull();
  expect(result.findings[0]).toMatchObject({ status: "unknown" });
});

it("reports unknown when none of the listed name servers answers", async () => {
  delegate(null, null);
  fixture.dns(alpha, "SOA", { rcode: 2 });
  fixture.dns(alpha, "NS", query => query.recursive
    ? { answers: [dns1, dns2].map(data => ({ name: alpha, type: "NS", data })) }
    : { rcode: 2 });
  const result = await checkDomain({ domain: alpha }, network);
  expect(result.findings[0]).toEqual({ kind: "name_servers", status: "unknown", code: "dns_no_answer" });
});

it("refuses a listed name server that resolves privately", async () => {
  delegate(1, 1);
  fixture.dns(dns1, "A", { answers: [{ name: dns1, type: "A", data: "127.0.0.1" }] });
  expect(await network.dnsAt(dns1, alpha, "SOA")).toEqual({ ok: false, reason: "refused" });
  expect(fixture.dnsCalls.some(call => !call.recursive)).toBe(false);
});

it.each([
  { days: -1, code: "cert_expired", expected: "problem" },
  { days: 5, code: "cert_due", expected: "problem" },
  { days: 14, code: "cert_due", expected: "problem" },
  { days: 15, code: "cert_soon", expected: "advice" },
  { days: 20, code: "cert_soon", expected: "advice" },
  { days: 30, code: "cert_soon", expected: "advice" },
  { days: 31, code: "cert_valid", expected: "pass" },
])("classifies a certificate with $days days left", async ({ days, code, expected }) => {
  const expiry = new Date(new X509Certificate(fixture.options.ca).validTo).getTime();
  setClock(() => new Date(expiry - days * dayMs));
  const result = await checkDomain({ domain: alpha }, network);
  expect(result.findings[1]).toEqual({ kind: "certificate", status: expected, code });
  expect(result.certificate?.daysLeft).toBe(days);
});

it("reports a wrong name or untrusted self-signed certificate", async () => {
  const wrong = await checkDomain({ domain: "gamma.example" }, network);
  expect(wrong.findings[1]).toEqual({ kind: "certificate", status: "problem", code: "cert_wrong_name" });
  const untrusted = createNetwork({ fakeServices: "1", fixture: { ...fixture.options, ca: Buffer.alloc(0) } });
  const result = await checkDomain({ domain: alpha }, untrusted);
  expect(result.findings[1]).toEqual({ kind: "certificate", status: "problem", code: "cert_untrusted" });
});

it.each([
  [200, "pass"], [404, "problem"], [401, "unknown"], [403, "unknown"], [429, "unknown"], [500, "problem"],
] as const)("classifies a homepage responding with %i as %s", async (httpStatus, expected) => {
  fixture.web(alpha, "/", { status: httpStatus });
  const result = await checkDomain({ domain: alpha }, network);
  expect(status(result.findings, "availability")).toBe(expected);
  expect(result.statusCode).toBe(httpStatus);
});

it("reports missing DNS and refused connections as problems and a single timeout as unknown", async () => {
  const missing = await checkDomain({ domain: "absent.example" }, network);
  expect(missing.findings[3]).toEqual({ kind: "availability", status: "problem", code: "no_address" });
  const refused = createNetwork({ fakeServices: "1", fixture: { ...fixture.options, httpPort: 4418 } });
  const refusedResult = await checkDomain({ domain: alpha }, refused);
  expect(refusedResult.findings[3]).toEqual({ kind: "availability", status: "problem", code: "connection_refused" });
  fixture.web(alpha, "/", { delayMs: 1000 });
  const slow = createNetwork({ fakeServices: "1", fixture: { ...fixture.options, timeouts: { requestMs: 75 } } });
  const timedOut = await checkDomain({ domain: alpha }, slow);
  expect(timedOut.findings[3]).toEqual({ kind: "availability", status: "unknown", code: "site_timeout" });
});

it("retains hops on HTTP redirects, a loop, and an eleven-hop chain", async () => {
  fixture.web(alpha, "/", { status: 302, headers: { location: `http://${beta}/` } });
  const insecure = await checkDomain({ domain: alpha }, network);
  expect(insecure.findings[2]).toEqual({ kind: "redirects", status: "problem", code: "redirect_insecure" });
  expect(insecure.hops).toEqual([{ from: `http://${alpha}/`, to: `http://${beta}/`, status: 302 }]);

  fixture.web(alpha, "/", { status: 302, headers: { location: "/" } });
  const loop = await checkDomain({ domain: alpha }, network);
  expect(loop.findings[2]).toEqual({ kind: "redirects", status: "problem", code: "redirect_loop" });
  expect(loop.hops).toHaveLength(1);

  fixture.web(alpha, "/", { status: 302, headers: { location: "/1" } });
  for (let hop = 1; hop <= 10; hop++) fixture.web(alpha, `/${hop}`, { status: 302, headers: { location: `/${hop + 1}` } });
  const long = await checkDomain({ domain: alpha }, network);
  expect(long.findings[2]).toEqual({ kind: "redirects", status: "problem", code: "redirect_limit" });
  expect(long.hops).toHaveLength(10);
});

it.each([
  ["Adele.ns.cloudflare.com.", "Cloudflare"], ["ns-101.awsdns-35.co.uk", "Route 53"],
  ["ns34.domaincontrol.com", "GoDaddy"], ["dns1.registrar-servers.com", "Namecheap"], ["ns-cloud-a1.googledomains.com", "Google Cloud DNS"],
  ["ns1-01.azure-dns.com", "Azure DNS"], ["ns1.squarespacedns.com", "Squarespace"], ["ns1.wixdns.net", "Wix"],
  ["ns1.shopify.com", "Shopify"], ["ns1.digitalocean.com", "DigitalOcean"], ["ns1.dns-parking.com", "Hostinger"],
  ["ns1.bluehost.com", "Bluehost"], ["ns1018.ui-dns.de", "IONOS"], ["ns1.dnsimple.com", "DNSimple"],
  ["dns1.p01.nsone.net", "NS1"], ["ns1.vercel-dns.com", "Vercel"], ["ns1.netlify.com", "Netlify"],
  ["cloudflare.com.evil.example", null], ["ns-101.awsdns-35.net.evil.example", null], ["unrecognized.example", null],
])("identifies provider for %s by the registrable domain", (host, company) => {
  expect(dnsProvider([host])).toBe(company);
});

it("leaves the provider unknown if the servers disagree", () => {
  expect(dnsProvider(["ns1.digitalocean.com", "a.ns.cloudflare.com"])).toBeNull();
});

import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { fixtureInternet } from "../../../../tests/fixtures/internet";
import { createNetwork, type Network } from "../net";
import { checkSecurity } from "./index";

const alpha = "alpha.example";
const beta = "beta.example";
const url = `https://${alpha}/`;
const headers = {
  "strict-transport-security": "max-age=31536000",
  "content-security-policy": "default-src 'self'",
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "permissions-policy": "camera=()",
  "x-frame-options": "DENY",
};

let fixture: Awaited<ReturnType<typeof fixtureInternet>>;
let network: Network;
beforeAll(async () => {
  fixture = await fixtureInternet();
  network = createNetwork({ fakeServices: "1", fixture: fixture.options });
});
beforeEach(() => fixture.reset());
afterAll(async () => { await fixture?.close(); });

it("reads the six headers from the final HTTPS page after a redirect", async () => {
  fixture.web(alpha, "/start", { status: 302, headers: { location: `https://${beta}/final` } });
  fixture.web(beta, "/final", { headers });
  const result = await checkSecurity({ url: `http://${alpha}/start` }, network);
  expect(result).toMatchObject({ status: "pass", problems: 0, pageUrl: `https://${beta}/final` });
  expect(result.findings.map(({ name, status, value }) => [name, status, value])).toEqual([
    ["strict-transport-security", "pass", headers["strict-transport-security"]],
    ["content-security-policy", "pass", headers["content-security-policy"]],
    ["x-content-type-options", "pass", headers["x-content-type-options"]],
    ["referrer-policy", "pass", headers["referrer-policy"]],
    ["permissions-policy", "pass", headers["permissions-policy"]],
    ["frame-protection", "pass", headers["x-frame-options"]],
  ]);
});

it.each(Object.keys(headers) as Array<keyof typeof headers>)("counts a missing %s as one problem", async name => {
  const present: Partial<typeof headers> = { ...headers };
  delete present[name];
  fixture.web(alpha, "/", { headers: present });
  const result = await checkSecurity({ url }, network);
  expect(result).toMatchObject({ status: "problem", problems: 1 });
  const missing = result.findings.filter(item => item.status === "problem");
  expect(missing.map(({ name }) => name)).toEqual([name === "x-frame-options" ? "frame-protection" : name]);
});

it("groups all missing headers into a single problem", async () => {
  fixture.web(alpha, "/", { headers: {} });
  const result = await checkSecurity({ url }, network);
  expect(result.problems).toBe(1);
  expect(result.findings.filter(finding => finding.status === "problem")).toHaveLength(6);
});

it("recognizes CSP frame-ancestors in place of X-Frame-Options", async () => {
  const present: Partial<typeof headers> = { ...headers, "content-security-policy": "default-src 'self'; frame-ancestors 'none'" };
  delete present["x-frame-options"];
  fixture.web(alpha, "/", { headers: present });
  const result = await checkSecurity({ url }, network);
  expect(result.problems).toBe(0);
  expect(result.findings.find(item => item.name === "frame-protection")).toMatchObject({
    status: "pass", source: "content-security-policy", value: "frame-ancestors 'none'",
  });
});

it("treats report-only CSP as observation and unrestricted framing as advice", async () => {
  const present: Record<string, string> = { ...headers, "content-security-policy-report-only": "frame-ancestors 'none'" };
  delete present["x-frame-options"];
  fixture.web(alpha, "/", { headers: present });
  let result = await checkSecurity({ url }, network);
  expect(result.findings.find(finding => finding.name === "frame-protection")).toMatchObject({ status: "problem", code: "header_missing" });
  fixture.web(alpha, "/", { headers: { ...headers, "content-security-policy": "frame-ancestors *" } });
  result = await checkSecurity({ url }, network);
  expect(result.findings.find(finding => finding.name === "frame-protection")).toMatchObject({ status: "advice", code: "frame_unrestricted" });
});

it.each([
  ["max-age=86400; includeSubDomains", 86400, "advice"],
  ["max-age=15551999", 15551999, "advice"],
  ['max-age="15552000"', 15552000, "pass"],
  ["max-age=15552000", 15552000, "pass"],
  ['max-age="86400', null, "advice"],
] as const)("classifies HSTS %s with its parsed duration", async (hsts, maxAge, status) => {
  fixture.web(alpha, "/", { headers: { ...headers, "strict-transport-security": hsts } });
  const result = await checkSecurity({ url }, network);
  expect(result).toMatchObject({ status, problems: 0 });
  expect(result.findings[0]).toMatchObject({ status, maxAge });
});

it("does not score an HTTP page or a failed HTTPS request", async () => {
  fixture.web(alpha, "/", { headers });
  expect(await checkSecurity({ url: `http://${alpha}/` }, network)).toMatchObject({ status: "unknown", code: "security_no_https", findings: [] });
  fixture.web(alpha, "/", { status: 403, headers });
  expect(await checkSecurity({ url }, network)).toMatchObject({ status: "unknown", code: "security_page_unavailable", findings: [] });
});

it("gets the HTTPS headers independently of the size or encoding of the response body", async () => {
  fixture.web(alpha, "/", { headers: { ...headers, "content-encoding": "fixture-unsupported" }, body: Buffer.alloc(2_200_000, 120) });
  expect(await checkSecurity({ url }, network)).toMatchObject({ status: "pass", problems: 0 });
  expect(fixture.webCalls.map(({ method }) => method)).toEqual(["GET"]);
  await expect.poll(() => fixture.connections()).toBe(0);
});

it("does not request a path that performs an action after a redirect", async () => {
  fixture.web(alpha, "/", { status: 302, headers: { location: "/logout" } });
  expect(await checkSecurity({ url }, network)).toMatchObject({ status: "unknown" });
  expect(fixture.webCalls.map(({ path }) => path)).toEqual(["/"]);
});

import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { fixtureInternet } from "../../../tests/fixtures/internet";
import { readEnv } from "./env";
import { checkerServer } from "./server";

const token = "test-checker-token-that-is-long-enough";
const server = checkerServer({ CHECKER_TOKEN: token });
let base = "";
beforeAll(() => new Promise<void>((done) => server.listen(0, "127.0.0.1", () => { base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`; done(); })));
afterAll(() => new Promise((done) => server.close(done)));

it("is healthy without a token, and refuses everything else", async () => {
  expect((await fetch(`${base}/health`)).status).toBe(200);
  expect((await fetch(`${base}/run`, { method: "POST" })).status).toBe(401);
  expect((await fetch(`${base}/run`, { method: "POST", headers: { "x-checker-token": token } })).status).toBe(404);
});

it("refuses development settings in production", () => {
  expect(() => readEnv({ NODE_ENV: "production", CHECKER_TOKEN: token, FAKE_SERVICES: "1" })).toThrow("not allowed in production");
  expect(() => readEnv({ NODE_ENV: "production", CHECKER_TOKEN: "local-checker-token-at-least-32-characters" })).toThrow("local value");
});

it("validates the network route's body before calling the client", async () => {
  const run = (body: unknown) => fetch(`${base}/run/network`, {
    method: "POST", headers: { "x-checker-token": token }, body: JSON.stringify(body),
  });
  expect((await run({ url: 123 })).status).toBe(400);
  expect(await (await run({ url: "http://alpha.example" })).json()).toEqual({ status: "unknown", reason: "refused" });
});

describe("checks through the local fixture internet", () => {
  let fixture: Awaited<ReturnType<typeof fixtureInternet>>;
  let checker: ReturnType<typeof checkerServer>;
  const alpha = "alpha.example";

  beforeAll(async () => {
    fixture = await fixtureInternet();
    checker = checkerServer({ CHECKER_TOKEN: token, FAKE_SERVICES: "1" }, fixture.options);
    checker.listen(4418, "127.0.0.1");
    await once(checker, "listening");
  });
  beforeEach(() => fixture.reset());
  afterAll(async () => {
    checker.closeAllConnections();
    await new Promise<void>(resolve => checker.close(() => resolve()));
    await fixture.close();
  });

  const post = (check: string, body: unknown) => fetch(`http://127.0.0.1:4418/run/${check}`, {
    method: "POST",
    headers: { "x-checker-token": token, "content-type": "application/json" },
    body: JSON.stringify(body),
  });

  it("reports transport reachability without turning an HTTP error into a passing finding", async () => {
    fixture.web(alpha, "/offline", { status: 503 });
    const response = await post("network", { url: `http://${alpha}/offline` });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "reachable", httpStatus: 503 });
    expect(fixture.webCalls).toMatchObject([{ host: alpha, path: "/offline", method: "HEAD" }]);
  });

  it("checks all four mail records through the authenticated route and validates selectors", async () => {
    const name = "alpha.example";
    fixture.dns(name, "TXT", { answers: [{ name, type: "TXT", data: [Buffer.from("v=spf1 -all")] }] });
    fixture.dns(name, "MX", { answers: [{ name, type: "MX", data: { preference: 0, exchange: "." } }] });
    const dmarc = `_dmarc.${name}`;
    fixture.dns(dmarc, "TXT", { answers: [{ name: dmarc, type: "TXT", data: [Buffer.from("v=DMARC1; p=none")] }] });
    for (const selector of ["bad/selector", "bad selector", "bad_selector", "-bad", "bad..selector", "bad;selector"]) {
      const refused = await post("mail", { domain: name, selector });
      expect(refused.status).toBe(400);
      await refused.json();
    }
    expect(fixture.dnsCalls).toHaveLength(0);
    const response = await post("mail", { domain: name });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ findings: [
      { kind: "spf", status: "pass", code: "spf_valid", raw: ["v=spf1 -all"], parts: [{ code: "version", value: "v=spf1" }, { code: "all_reject", value: "-all" }] },
      { kind: "mx", status: "pass", code: "mx_no_mail", raw: ["0 ."] },
      { kind: "dmarc", status: "advice", code: "dmarc_watch_only", policy: "none" },
      { kind: "dkim", status: "not_checked", code: "dkim_needs_selector" },
    ] });
  });

  it("returns domain findings and watch values through the authenticated route", async () => {
    expect((await post("domain", { domain: "127.0.0.1" })).status).toBe(400);
    fixture.web(alpha, "/", { status: 301, headers: { location: "https://beta.example/" } });
    const response = await post("domain", { domain: alpha });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      findings: [
        { kind: "name_servers", status: "unknown" },
        { kind: "certificate", status: "pass" },
        { kind: "redirects", status: "pass" },
        { kind: "availability", status: "pass" },
      ],
      records: { A: ["93.184.216.34"] },
      certificate: { issuer: alpha },
      hops: [{ from: `http://${alpha}/`, to: "https://beta.example/", status: 301 }],
      statusCode: 200,
    });
  });

  it("runs Links and Security against the fixture routes", async () => {
    fixture.web(alpha, "/", { headers: { "content-type": "text/html" }, body: '<a href="/missing">Missing</a>' });
    fixture.web(alpha, "/missing", { status: 404 });
    const links = await post("links", { url: `http://${alpha}/` });
    expect(links.status).toBe(200);
    expect(await links.json()).toMatchObject({ status: "problem", problems: 1, links: [{ code: "link_missing_page", statusCode: 404 }] });

    fixture.web(alpha, "/secure", { headers: { "content-security-policy": "frame-ancestors 'none'" } });
    const security = await post("security", { url: `https://${alpha}/secure` });
    expect(security.status).toBe(200);
    expect(await security.json()).toMatchObject({
      status: "problem", problems: 1, pageUrl: `https://${alpha}/secure`,
      findings: expect.arrayContaining([{ name: "frame-protection", status: "pass", code: "header_present",
        value: "frame-ancestors 'none'", source: "content-security-policy" }]),
    });
  });
});

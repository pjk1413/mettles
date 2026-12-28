import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { fixtureInternet } from "../../../../tests/fixtures/internet";
import { createNetwork, networkLimits, type Network } from "../net";
import { checkLinks } from "./index";

const alpha = "alpha.example";
const beta = "beta.example";
const start = `http://${alpha}/`;
const html = { "content-type": "text/html; charset=UTF-8" };

let fixture: Awaited<ReturnType<typeof fixtureInternet>>;
let network: Network;
beforeAll(async () => {
  fixture = await fixtureInternet();
  network = createNetwork({ fakeServices: "1", fixture: fixture.options });
});
beforeEach(() => fixture.reset());
afterAll(async () => { await fixture?.close(); });

function page(links: string) {
  fixture.web(alpha, "/", { headers: html, body: `<!doctype html><html><body>${links}</body></html>` });
}

it("returns the exact findings for 60 links across five hosts", async () => {
  const hosts = [alpha, beta, "gamma.example", "delta.example", "epsilon.example"];
  const scenarios = [
    { code: 200, status: "pass" }, { code: 404, status: "problem" }, { code: 410, status: "problem" },
    { code: 403, status: "unknown" }, { code: 429, status: "unknown" }, { code: 405, status: "unknown" },
    { code: 500, status: "problem" }, { code: 200, status: "pass" }, { code: 200, status: "pass" },
    { code: 200, status: "pass" }, { code: 404, status: "problem" }, { code: 200, status: "pass" },
  ];
  const expected = hosts.flatMap(host => scenarios.map(({ code, status }, index) => {
    const path = `/link-${index}`;
    const url = `http://${host}${path}`;
    fixture.web(host, path, { status: code });
    return { url, text: `${host} ${index}`, status, statusCode: code };
  }));
  page(expected.map(({ url, text }) => `<a href="${url}">${text}</a>`).join(""));
  const result = await checkLinks({ url: start }, network);
  expect(result.links.map(({ url, text, status, statusCode }) => ({ url, text, status, statusCode }))).toEqual(expected);
  expect(result.problems).toBe(20);
  expect(result.limited).toBe(false);
});

it("confirms failing HEAD results with GET and requires two server errors", async () => {
  const paths = ["/recover", "/file.pdf", "/both-405", "/confirmed", "/single", "/denied", "/throttled", "/not-found"];
  page(paths.map(path => `<a href="${path}">${path}</a>`).join(""));
  fixture.web(alpha, "/recover", ({ method }) => ({ status: method === "HEAD" ? 405 : 200 }));
  fixture.web(alpha, "/file.pdf", { status: 410 });
  fixture.web(alpha, "/both-405", { status: 405 });
  fixture.web(alpha, "/confirmed", { status: 500 });
  let getCalls = 0;
  fixture.web(alpha, "/single", ({ method }) => ({ status: method === "HEAD" ? 405 : ++getCalls === 1 ? 500 : 200 }));
  fixture.web(alpha, "/denied", { status: 403 });
  fixture.web(alpha, "/throttled", { status: 429 });
  fixture.web(alpha, "/not-found", { status: 404 });
  const result = await checkLinks({ url: start }, network);
  expect(result.links.map(link => [link.status, link.code])).toEqual([
    ["pass", "link_works"], ["problem", "link_missing_file"], ["unknown", "link_unavailable"], ["problem", "link_missing_page"],
    ["pass", "link_works"], ["unknown", "link_turned_away"], ["unknown", "link_turned_away"], ["problem", "link_missing_page"],
  ]);
  for (const path of ["/recover", "/both-405", "/confirmed", "/not-found"]) {
    expect(fixture.webCalls.filter(call => call.path === path).map(call => call.method)).toEqual(["HEAD", "GET"]);
  }
  expect(fixture.webCalls.filter(call => call.path === "/single").map(call => call.method)).toEqual(["HEAD", "GET", "GET"]);
  expect(fixture.webCalls.filter(call => call.path === "/denied").map(call => call.method)).toEqual(["HEAD"]);
});

it("keeps timeouts and refusals unknown and never opens a private target", async () => {
  page('<a href="/slow">Slow</a><a href="http://127.0.0.1/">Private</a><a href="/pivot">Redirect</a><a href="http://absent.example/a">Gone</a>');
  fixture.web(alpha, "/slow", { delayMs: 1000 });
  fixture.web(alpha, "/pivot", { status: 302, headers: { location: `http://${beta}/private` } });
  fixture.dns(beta, "A", { answers: [{ name: beta, type: "A", data: "10.0.0.1" }] });
  const fast = createNetwork({ fakeServices: "1", fixture: { ...fixture.options, timeouts: { requestMs: 100 } } });
  const result = await checkLinks({ url: start }, fast);
  expect(result.links.map(link => [link.status, link.code])).toEqual([
    ["unknown", "link_timeout"], ["unknown", "link_refused"], ["unknown", "link_refused"], ["problem", "link_missing_page"],
  ]);
  expect(fixture.webCalls.map(call => [call.host, call.path]).sort()).toEqual([[alpha, "/"], [alpha, "/pivot"], [alpha, "/slow"]]);
  await expect.poll(() => fixture.connections()).toBe(0);
});

it("skips actions, fragments and requested URLs and never follows a redirect to an action", async () => {
  page([
    '<a href="/logout">Sign out</a>', '<a href="/SignOut">Sign out</a>', '<a href="/item/%64elete">Delete</a>',
    '<a href="/prefs/unsubscribe">Unsubscribe</a>', '<a href="/cart/add/42">Buy</a>',
    '<a href="/skip">Ignored</a>', '<a href="#here">Same page</a>', '<a href="mailto:owner@alpha.example">Email</a>',
    '<a href="/docs?q=mail&amp;topic=dns#start">Check &amp; fix</a>', '<a href="/docs?q=mail&amp;topic=dns#end">Duplicate</a>',
    '<a href="/go">Redirect</a>', '<a href="https://user:secret@beta.example/account">Credentials</a>',
  ].join(""));
  fixture.web(alpha, "/go", { status: 302, headers: { location: "/cart/add/42" } });
  const result = await checkLinks({ url: start, skip: ["/skip"] }, network);
  expect(result.links.map(({ url, text, status }) => [url, text, status])).toEqual([
    [`${start}docs?q=mail&topic=dns`, "Check & fix", "pass"], [`${start}go`, "Redirect", "unknown"],
    [`https://${beta}/account`, "Credentials", "unknown"],
  ]);
  expect(fixture.webCalls.map(call => call.path).sort()).toEqual(["/", "/docs?q=mail&topic=dns", "/go"]);
});

it("opens only 200 distinct eligible links", async () => {
  page(Array.from({ length: 205 }, (_, i) => `<a href="/p${i}">P${i}</a><a href="/p${i}#section">Duplicate</a>`).join(""));
  const result = await checkLinks({ url: start }, network);
  expect(result.limited).toBe(true);
  expect(result.links.map(link => link.url)).toEqual(Array.from({ length: 200 }, (_, i) => `${start}p${i}`));
  expect(fixture.webCalls).toHaveLength(201);
}, 10_000);

it("limits a shared redirect destination to two simultaneous requests", async () => {
  let active = 0;
  let peak = 0;
  const hosts = [alpha, beta, "gamma.example", "delta.example", "epsilon.example"];
  page(hosts.map((host, index) => {
    fixture.web(host, "/go", { status: 302, headers: { location: `http://${beta}/final-${index}` } });
    fixture.web(beta, `/final-${index}`, {
      stream(response) {
        active++;
        peak = Math.max(peak, active);
        const timer = setTimeout(() => response.end(), 35);
        response.once("close", () => { clearTimeout(timer); active--; });
      },
    });
    return `<a href="http://${host}/go">Go ${index}</a>`;
  }).join(""));
  const result = await checkLinks({ url: start }, network);
  expect(result.links.map(link => [link.status, link.finalDomain])).toEqual(hosts.map(() => ["pass", beta]));
  expect(peak).toBe(2);
  await expect.poll(() => active).toBe(0);
});

it("distinguishes no links, non-HTML, and oversized pages", async () => {
  page("<p>No links</p>");
  expect(await checkLinks({ url: start }, network)).toMatchObject({ status: "pass", code: "links_empty", links: [] });
  fixture.web(alpha, "/", { status: 200, headers: { "content-type": "text/plain" }, body: '<a href="/ignored">Ignored</a>' });
  expect(await checkLinks({ url: start }, network)).toMatchObject({ status: "unknown", code: "links_not_html", links: [] });
  fixture.web(alpha, "/", { headers: html, body: Buffer.alloc(networkLimits.bytes + 1, 120) });
  expect(await checkLinks({ url: start }, network)).toMatchObject({ status: "unknown", code: "links_page_too_large", links: [] });
  expect(fixture.webCalls.every(call => call.path === "/")).toBe(true);
});

it("keeps the GET status when its body would exceed the page limit", async () => {
  page('<a href="/missing">Missing</a>');
  fixture.web(alpha, "/missing", ({ method }) => ({
    status: method === "HEAD" ? 405 : 404,
    body: method === "GET" ? Buffer.alloc(networkLimits.bytes + 1, 120) : "",
  }));
  const result = await checkLinks({ url: start }, network);
  expect(result.links).toMatchObject([{ status: "problem", code: "link_missing_page", statusCode: 404 }]);
  await expect.poll(() => fixture.connections()).toBe(0);
});

it("shares the two slots across simultaneous checks", async () => {
  let active = 0;
  let peak = 0;
  page('<a href="http://beta.example/one">One</a><a href="http://beta.example/two">Two</a>');
  for (const path of ["/one", "/two"]) {
    fixture.web(beta, path, {
      stream(response) {
        active++;
        peak = Math.max(peak, active);
        const timer = setTimeout(() => response.end(), 40);
        response.once("close", () => { clearTimeout(timer); active--; });
      },
    });
  }
  const checks = await Promise.all([checkLinks({ url: start }, network), checkLinks({ url: start }, network)]);
  expect(checks.map(check => check.links.map(link => link.status))).toEqual([["pass", "pass"], ["pass", "pass"]]);
  expect(peak).toBe(2);
});

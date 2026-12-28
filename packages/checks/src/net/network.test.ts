import { gzipSync } from "node:zlib";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createNetwork, networkLimits, type Network } from "./index";
import { fixtureInternet } from "../../../../tests/fixtures/internet";

const alpha = "alpha.example";
const beta = "beta.example";
const liveV4 = "93.184.216.34";
const privateAddresses = [
  "127.0.0.1", "10.0.0.1", "172.16.0.1", "192.168.0.1", "169.254.169.254",
  "100.64.0.1", "0.0.0.0", "::1", "fc00::1", "fe80::1", "::ffff:127.0.0.1", "::7f00:1",
];

let fixture: Awaited<ReturnType<typeof fixtureInternet>>;
let network: Network;
beforeAll(async () => {
  fixture = await fixtureInternet();
  network = createNetwork({ fakeServices: "1", fixture: fixture.options });
});
beforeEach(() => fixture.reset());
afterAll(async () => { await fixture?.close(); });

it.each([
  ...privateAddresses.map(address => `http://${address.includes(":") ? `[${address}]` : address}/`),
  "http://2130706433/", "http://0x7f000001/", "http://0177.0.0.1/",
  "http://134744072/", "http://0x08080808/",
  "http://alpha.example:8080/", "https://alpha.example:8443/", "ftp://alpha.example/",
  "file:///etc/hosts", "https://name:password@alpha.example/", "http://@alpha.example/",
  "http://host/", "http://host.local/", "https://alpha.example\\@beta.example/",
])("refuses URL %s before DNS or HTTP", async (url) => {
  expect(await network.request(url)).toEqual({ ok: false, reason: "refused" });
  expect(fixture.dnsCalls).toHaveLength(0);
  expect(fixture.webCalls).toHaveLength(0);
});

it.each(privateAddresses)("refuses a public answer mixed with %s", async address => {
  const type = address.includes(":") ? "AAAA" : "A";
  fixture.dns(alpha, "A", { answers: [{ name: alpha, type: "A", data: liveV4 }] });
  fixture.dns(alpha, type, {
    answers: type === "A"
      ? [{ name: alpha, type, data: liveV4 }, { name: alpha, type, data: address }]
      : [{ name: alpha, type, data: address }],
  });
  expect(await network.request(`http://${alpha}/`)).toEqual({ ok: false, reason: "refused" });
  expect(fixture.webCalls).toHaveLength(0);
});

it("rechecks names on redirects and refuses a private destination before connecting", async () => {
  fixture.web(alpha, "/", { status: 302, headers: { location: `http://${beta}/` } });
  fixture.dns(beta, "AAAA", { answers: [{ name: beta, type: "AAAA", data: "::ffff:127.0.0.1" }] });
  expect(await network.request(`http://${alpha}/`)).toEqual({ ok: false, reason: "refused" });
  expect(fixture.webCalls.map(call => call.host)).toEqual([alpha]);
});

it.each(["http://127.0.0.1/", "http://8.8.8.8/", "http://beta.example:8080/", "//@beta.example/"])(
  "refuses redirect location %s before another request", async location => {
    fixture.web(alpha, "/", { status: 302, headers: { location } });
    expect(await network.request(`http://${alpha}/`)).toEqual({ ok: false, reason: "refused" });
    expect(fixture.webCalls).toHaveLength(1);
    expect(fixture.dnsCalls).toHaveLength(2);
  },
);

it("connects with only the first resolution of a name whose next answer would be private", async () => {
  fixture.dns(alpha, "A", (_, count) => ({ answers: [{ name: alpha, type: "A", data: count === 1 ? liveV4 : "127.0.0.1" }] }));
  const response = await network.request(`https://${alpha}/`);
  expect(response).toMatchObject({ ok: true, value: { status: 200, body: Buffer.from(`Fixture for ${alpha}`) } });
  expect(fixture.dnsCalls.map(call => call.type).sort()).toEqual(["A", "AAAA"]);
  expect(fixture.webCalls).toEqual([{ host: alpha, path: "/", method: "GET", servername: alpha }]);
  expect(await network.request(`https://${alpha}/`)).toEqual({ ok: false, reason: "refused" });
  expect(fixture.webCalls).toHaveLength(1);
});

it("reads a certificate with SNI and sends no HTTP request", async () => {
  const certificate = await network.certificate(`https://${beta}`);
  expect(certificate).toMatchObject({
    ok: true, value: { trusted: true, nameMatches: true, certificate: { subjectaltname: expect.stringContaining(beta) } },
  });
  expect(await network.certificate("https://gamma.example")).toMatchObject({ ok: true, value: { trusted: false, nameMatches: false } });
  expect(fixture.webCalls).toHaveLength(0);
});

it("uses the alternate resolver after a timeout and keeps TXT parts", async () => {
  const retrying = createNetwork({ fakeServices: "1", fixture: { ...fixture.options, timeouts: { dnsMs: 75 } } });
  const parts = [Buffer.from("v=spf1 "), Buffer.from("-all")];
  fixture.dns(alpha, "TXT", query => query.resolver === 0
    ? { drop: true }
    : { answers: [{ name: alpha, type: "TXT", data: parts }] });
  expect(await retrying.dns(alpha, "TXT")).toMatchObject({ ok: true, value: { rcode: "NOERROR", answers: [{ data: parts }] } });
  expect(fixture.dnsCalls.map(call => call.resolver)).toEqual([0, 1]);
});

it("uses DNS over TCP when the datagram is truncated", async () => {
  const data = [Buffer.from("a long record")];
  fixture.dns(alpha, "TXT", ({ transport }) => transport === "udp"
    ? { truncated: true }
    : { answers: [{ name: alpha, type: "TXT", data }] });
  expect(await network.dns(alpha, "TXT")).toMatchObject({ ok: true, value: { answers: [{ data }] } });
  expect(fixture.dnsCalls.map(({ resolver, transport }) => [resolver, transport])).toEqual([[0, "udp"], [0, "tcp"]]);
});

it("stops after one retry and distinguishes server failure from a missing name", async () => {
  const retrying = createNetwork({ fakeServices: "1", fixture: { ...fixture.options, timeouts: { dnsMs: 75 } } });
  fixture.dns(alpha, "TXT", { drop: true });
  expect(await retrying.dns(alpha, "TXT")).toEqual({ ok: false, reason: "timeout" });
  expect(fixture.dnsCalls.map(call => call.resolver)).toEqual([0, 1]);
  fixture.dns(beta, "TXT", { rcode: 2 });
  expect(await retrying.dns(beta, "TXT")).toEqual({ ok: false, reason: "unavailable" });
  expect(await retrying.dns("absent.example", "TXT")).toEqual({ ok: true, value: { rcode: "NXDOMAIN", answers: [] } });
});

describe("bounded HTTP", () => {
  it("disconnects from an endless body at the byte limit", async () => {
    fixture.web(alpha, "/endless", {
      stream(response) {
        const chunk = Buffer.alloc(16 * 1024, 120);
        const write = () => {
          while (!response.destroyed) {
            if (!response.write(chunk)) {
              response.once("drain", write);
              return;
            }
          }
        };
        write();
      },
    });
    expect(await network.request(`http://${alpha}/endless`)).toEqual({ ok: false, reason: "body_limit" });
    await expect.poll(() => fixture.connections()).toBe(0);
  });

  it("measures compressed responses after decompression", async () => {
    const accepted = gzipSync(Buffer.alloc(networkLimits.bytes, 120));
    const tooLarge = gzipSync(Buffer.alloc(networkLimits.bytes + 1, 120));
    fixture.web(alpha, "/at-limit", { headers: { "content-encoding": "gzip" }, body: accepted });
    fixture.web(alpha, "/over-limit", { headers: { "content-encoding": "gzip" }, body: tooLarge });
    const response = await network.request(`http://${alpha}/at-limit`);
    expect(response.ok && response.value.body.length).toBe(networkLimits.bytes);
    expect(await network.request(`http://${alpha}/over-limit`)).toEqual({ ok: false, reason: "body_limit" });
    await expect.poll(() => fixture.connections()).toBe(0);
  });

  it("times out before slow headers and closes the connection", async () => {
    const fast = createNetwork({ fakeServices: "1", fixture: { ...fixture.options, timeouts: { requestMs: 75 } } });
    fixture.web(alpha, "/", { delayMs: 1000 });
    expect(await fast.request(`http://${alpha}/`)).toEqual({ ok: false, reason: "timeout" });
    expect(fixture.webCalls).toHaveLength(1);
    await expect.poll(() => fixture.connections()).toBe(0);
  });

  it("stops redirect loops and chains longer than 10 hops", async () => {
    fixture.web(alpha, "/loop", { status: 302, headers: { location: "/loop" } });
    expect(await network.request(`http://${alpha}/loop`)).toEqual({ ok: false, reason: "redirect_loop" });
    expect(fixture.webCalls).toHaveLength(1);
    for (let hop = 0; hop <= 10; hop++) {
      fixture.web(alpha, `/${hop}`, { status: 301, headers: { location: `/${hop + 1}` } });
    }
    expect(await network.request(`http://${alpha}/0`)).toEqual({ ok: false, reason: "redirect_limit" });
    expect(fixture.webCalls).toHaveLength(12);
    expect(await network.request(`http://${alpha}/1`)).toMatchObject({ ok: true, value: { status: 200, url: `http://${alpha}/11` } });
    await expect.poll(() => fixture.connections()).toBe(0);
  });

  it("ends the whole check even when each individual request is within its limit", async () => {
    const short = createNetwork({ fakeServices: "1", fixture: { ...fixture.options, timeouts: { checkMs: 300, requestMs: 1000 } } });
    fixture.web(alpha, "/1", { delayMs: 50, status: 302, headers: { location: "/2" } });
    fixture.web(alpha, "/2", { delayMs: 500 });
    expect(await short.request(`http://${alpha}/1`)).toEqual({ ok: false, reason: "timeout" });
    expect(fixture.webCalls.map(call => call.path)).toEqual(["/1", "/2"]);
    await expect.poll(() => fixture.connections()).toBe(0);
  });
});

it("refuses fixture routing outside fake mode and fails closed without a fixture", async () => {
  expect(() => createNetwork({ fakeServices: "0", fixture: fixture.options })).toThrow("FAKE_SERVICES=1");
  const fake = createNetwork({ fakeServices: "1" });
  expect(await fake.request(`http://${alpha}/`)).toEqual({ ok: false, reason: "unavailable" });
  expect(await fake.request("https://public.invalid/")).toEqual({ ok: false, reason: "refused" });
});

it("does not connect using an unrelated public address from a DNS reply", async () => {
  fixture.dns(beta, "A", { answers: [{ name: alpha, type: "A", data: liveV4 }] });
  expect(await network.request(`http://${beta}/`)).toEqual({ ok: false, reason: "no_address" });
  expect(fixture.webCalls).toHaveLength(0);
});

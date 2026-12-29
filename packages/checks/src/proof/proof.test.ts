import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { fixtureInternet } from "../../../../tests/fixtures/internet";
import { createNetwork, type Network } from "../net";
import { checkProof } from "./index";

const token = "a".repeat(40);
const path = "/.well-known/mettles.txt";
let fixture: Awaited<ReturnType<typeof fixtureInternet>>;
let network: ReturnType<typeof createNetwork>;

beforeAll(async () => {
  fixture = await fixtureInternet();
  network = createNetwork({ fakeServices: "1", fixture: fixture.options });
});
beforeEach(() => fixture.reset());
afterAll(async () => fixture.close());

function dns(domain: string, value: string) {
  const name = `_mettles.${domain}`;
  fixture.dns(name, "TXT", { answers: [{ name, type: "TXT", data: [Buffer.from("mettles-site="), Buffer.from(value)] }] });
}

it("accepts either exact DNS content or the HTTPS file independently", async () => {
  dns("alpha.example", token);
  fixture.web("alpha.example", path, { status: 503 });
  expect(await checkProof({ domain: "alpha.example", token }, network)).toEqual({ state: "found", method: "dns" });
  dns("alpha.example", "b".repeat(40));
  fixture.web("alpha.example", path, { body: token + "\r\n", status: 200 });
  expect(await checkProof({ domain: "alpha.example", token }, network)).toEqual({ state: "found", method: "file" });
  expect(await checkProof({ domain: "alpha.example", token: "c".repeat(40) }, network)).toEqual({ state: "missing" });
});

it("tries parent DNS names through the registrable domain and never falls back to its file", async () => {
  const domain = "sub.alpha.example";
  fixture.dns(domain, "A", { answers: [{ type: "A", name: domain, data: "93.184.216.34" }] });
  fixture.dns(domain, "AAAA", { answers: [] });
  fixture.web("alpha.example", path, { body: token });
  expect(await checkProof({ domain, token }, network)).toEqual({ state: "unknown" });
  expect(fixture.webCalls.some(call => call.host === "alpha.example")).toBe(false);
  dns("alpha.example", token);
  expect(await checkProof({ domain, token }, network)).toEqual({ state: "found", method: "dns" });
  expect(fixture.dnsCalls.some(call => call.name === "_mettles.alpha.example" && call.type === "TXT")).toBe(true);
  expect(fixture.dnsCalls.some(call => call.name === "_mettles.example")).toBe(false);
});

it("follows same-site HTTPS redirects and stops before another registrable domain", async () => {
  fixture.web("alpha.example", path, { status: 302, headers: { location: "https://beta.example/proof" } });
  fixture.web("beta.example", "/proof", { body: token });
  expect(await checkProof({ domain: "alpha.example", token }, network)).toEqual({ state: "missing" });
  expect(fixture.webCalls.map(call => call.host)).toEqual(["alpha.example"]);

  fixture.web("alpha.example", path, { status: 302, headers: { location: "/proof" } });
  fixture.web("alpha.example", "/proof", { body: token });
  expect(await checkProof({ domain: "alpha.example", token }, network)).toEqual({ state: "found", method: "file" });
});

it("keeps a temporary read failure distinct from an absent record or file", async () => {
  fixture.web("alpha.example", path, { status: 503 });
  expect(await checkProof({ domain: "alpha.example", token }, network)).toEqual({ state: "unknown" });
  fixture.web("alpha.example", path, { status: 404 });
  expect(await checkProof({ domain: "alpha.example", token }, network)).toEqual({ state: "missing" });
  fixture.dns("alpha.example", "A", { answers: [{ type: "A", name: "alpha.example", data: "127.0.0.1" }] });
  expect(await checkProof({ domain: "alpha.example", token }, network)).toEqual({ state: "unknown" });
});

it("refuses to inherit a parent file through a same-registrable-domain redirect", async () => {
  const parent = new URL(`https://alpha.example${path}`);
  const request = vi.fn<Network["request"]>(async (_url, options) => options?.allowUrl?.(parent)
    ? { ok: true, value: { url: parent.href, redirects: [parent.href], status: 200, headers: {}, body: Buffer.from(token) } }
    : { ok: false, reason: "skipped" });
  expect(await checkProof({ domain: "sub.alpha.example", token }, { ...network, request })).toEqual({ state: "missing" });
  expect(request).toHaveBeenCalledWith(`https://sub.alpha.example${path}`, expect.anything());
});

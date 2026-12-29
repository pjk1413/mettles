import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { formDomain, formSiteFixture } from "../../../../tests/fixtures/form-site";
import { fixtureInternet } from "../../../../tests/fixtures/internet";
import { createNetwork } from "../net";
import { inspectForms, markedMessage, submitCheckedForm } from "./index";

const address = "test-09876543210987654321@in.mettles.example";
const key = "face".repeat(8);
let fixture: Awaited<ReturnType<typeof fixtureInternet>>;
let network: ReturnType<typeof createNetwork>;
let site: ReturnType<typeof formSiteFixture>;

beforeAll(async () => {
  fixture = await fixtureInternet();
  network = createNetwork({ fakeServices: "1", fixture: fixture.options });
});
beforeEach(() => {
  fixture.reset();
  site = formSiteFixture(fixture);
});
afterAll(async () => fixture.close());

function input(path: string) {
  return { domain: formDomain, url: `https://${formDomain}/forms/${path}` };
}

it.each([
  ["basic", "", "POST", 200],
  ["multipart", "/multipart", "POST", 303],
  ["token", "/token", "POST", 200],
  ["options", "/options", "POST", 200],
  ["get", "/get", "GET", 200],
  ["two", "/two", "POST", 200],
])("reads %s passively and submits exactly the selected form with live answers", async (page, suffix, method, status) => {
  const pageInput = input(page);
  const preview = await inspectForms(pageInput, network);
  expect(preview.state).toBe("read");
  if (preview.state !== "read") throw new Error(preview.reason);
  expect(fixture.webCalls.map(call => [call.method, call.path])).toEqual([["GET", `/forms/${page}`]]);
  const index = page === "two" ? 1 : 0;
  if (index) expect(preview.forms.map(form => form.label)).toEqual(["Sales", "Support"]);
  const choice = preview.forms[index]!;
  expect(choice.fields.map(field => field.label)).toEqual(page === "options"
    ? ["Name", "Email", "Phone", "Message", "Topic", "Agree"] : ["Name", "Email", "Phone", "Message"]);
  expect(choice.fingerprint).toBeTruthy();
  expect(await submitCheckedForm({ ...pageInput, index, fingerprint: choice.fingerprint!, address, key }, network))
    .toEqual({ state: "accepted", status });
  expect(fixture.webCalls.map(call => [call.method, call.path.split("?")[0]])).toEqual([
    ["GET", `/forms/${page}`], ["GET", `/forms/${page}`], [method, `/forms/submit${suffix}`],
  ]);
  expect(site.leads).toHaveLength(1);
  const lineBreak = page === "multipart" ? "\r\n" : "\n";
  expect(site.leads[0]).toMatchObject({
    valid: true, values: { email: address, message: `${markedMessage}${lineBreak}${lineBreak}Mettles test key: ${key}` },
  });
  if (page === "multipart") expect(fixture.webCalls[2]?.post?.contentType).toMatch(/^multipart\/form-data;/u);
  if (page === "basic") expect(fixture.webCalls[2]?.post?.contentType).toBe("application/x-www-form-urlencoded");
  if (page === "token") expect(site.leads[0]?.cookie).toBe(`fixture-session=${site.leads[0]?.values.csrf}`);
  if (page === "options") expect(site.leads[0]?.values).toMatchObject({ topic: "support", agreed: "1" });
});

it.each([
  ["captcha", /CAPTCHA/iu], ["upload", /file upload/iu], ["payment", /payment/iu], ["script", /script|JavaScript/iu],
  ["email-only", /message field/iu],
])("refuses %s with its plain reason and sends zero lead requests", async (page, reason) => {
  const pageInput = input(page);
  const preview = await inspectForms(pageInput, network);
  expect(preview.state).toBe("read");
  if (preview.state !== "read") throw new Error(preview.reason);
  expect(preview.forms[0]?.reason).toMatch(reason);
  expect(preview.forms[0]?.fingerprint).toBeUndefined();
  expect(await submitCheckedForm({ ...pageInput, index: 0, fingerprint: "a".repeat(64), address, key }, network))
    .toMatchObject({ state: "unavailable", reason: expect.stringMatching(reason) });
  expect(fixture.webCalls.map(call => [call.method, call.path])).toEqual([["GET", `/forms/${page}`], ["GET", `/forms/${page}`]]);
  expect(site.leads).toEqual([]);
});

it("stops before a cross-host action or redirect and refuses a changed form", async () => {
  const pageInput = input("basic");
  const actual = await inspectForms(pageInput, network);
  if (actual.state !== "read") throw new Error(actual.reason);
  fixture.web(formDomain, "/forms/basic", {
    body: '<form method="post" action="https://beta.example/sink"><textarea name="message"></textarea><button>Send</button></form>',
  });
  const work = { ...pageInput, index: 0, fingerprint: actual.forms[0]!.fingerprint!, address, key };
  expect(await submitCheckedForm(work, network)).toMatchObject({ state: "unavailable", reason: expect.stringMatching(/site|host/iu) });
  fixture.web(formDomain, "/forms/basic", { status: 302, headers: { location: "https://beta.example/sink" } });
  expect(await submitCheckedForm(work, network)).toMatchObject({ state: "unavailable" });
  expect(fixture.webCalls.map(call => call.host)).toEqual([formDomain, formDomain, formDomain]);
});

it("distinguishes a rejected submission from a form page that did not load", async () => {
  const pageInput = input("basic");
  const preview = await inspectForms(pageInput, network);
  if (preview.state !== "read") throw new Error(preview.reason);
  const work = { ...pageInput, index: 0, fingerprint: preview.forms[0]!.fingerprint!, address, key };
  fixture.web(formDomain, "/forms/submit", { status: 422 });
  expect(await submitCheckedForm(work, network)).toEqual({ state: "rejected", reason: "The site didn’t accept the test lead." });
  for (const status of [403, 429, 503]) {
    fixture.web(formDomain, "/forms/submit", { status });
    expect(await submitCheckedForm(work, network)).toMatchObject({ state: "unavailable" });
  }
  fixture.web(formDomain, "/forms/basic", { status: 503 });
  expect(await submitCheckedForm(work, network)).toMatchObject({ state: "unavailable" });
});

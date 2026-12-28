import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { fixtureInternet } from "../../../../tests/fixtures/internet";
import { a, domain, ed25519FixtureKey, mailCases, mx, question, records, txt, type MailZone } from "../../../../tests/fixtures/mail-cases";
import { createNetwork, type DnsType, type Network } from "../net";
import { checkMail, type MailKind } from "./index";

it.each(mailCases)("$label", async ({ kind, input, zone, expected }) => {
  const findings = await checkMail(input, async (name, type) => ({ ok: true, value: zone[question(name, type)] ?? records() }));
  expect(findings).toHaveLength(4);
  expect(findings.find(result => result.kind === kind)).toMatchObject(expected);
});

const site = "mail.alpha.example";
const middle = "_spf.alpha.example";
const leaf = "_spf.beta.example";
const mx1 = "mx.alpha.example";
const mx2 = "mx.beta.example";
const ownerPolicy = "_dmarc.alpha.example";
const sitePolicy = "_dmarc.mail.alpha.example";
const selectorName = "s1._domainkey.mail.alpha.example";

type DnsCase = { kind: MailKind; name: string; type: DnsType };
const lookups = [
  { kind: "spf", name: site, type: "TXT" },
  { kind: "spf", name: middle, type: "TXT" },
  { kind: "spf", name: leaf, type: "TXT" },
  { kind: "mx", name: site, type: "MX" },
  { kind: "mx", name: mx1, type: "CNAME" },
  { kind: "mx", name: mx1, type: "A" },
  { kind: "mx", name: mx1, type: "AAAA" },
  { kind: "mx", name: mx2, type: "CNAME" },
  { kind: "mx", name: mx2, type: "A" },
  { kind: "mx", name: mx2, type: "AAAA" },
  { kind: "dmarc", name: sitePolicy, type: "TXT" },
  { kind: "dmarc", name: ownerPolicy, type: "TXT" },
  { kind: "dkim", name: selectorName, type: "TXT" },
] as const satisfies readonly DnsCase[];

let fixture: Awaited<ReturnType<typeof fixtureInternet>>;
let network: Network;
beforeAll(async () => {
  fixture = await fixtureInternet();
  network = createNetwork({ fakeServices: "1", fixture: { ...fixture.options, timeouts: { dnsMs: 75 } } });
});

beforeEach(() => fixture.reset());
afterAll(async () => { await fixture?.close(); });

function setWorkingRecords() {
  fixture.dns(site, "TXT", { answers: [txt(site, `v=spf1 include:${middle} -all`)] });
  fixture.dns(middle, "TXT", { answers: [txt(middle, `v=spf1 redirect=${leaf}`)] });
  fixture.dns(leaf, "TXT", { answers: [txt(leaf, "v=spf1 -all")] });
  fixture.dns(site, "MX", { answers: [mx(site, mx1), mx(site, mx2, 20)] });
  for (const target of [mx1, mx2]) {
    fixture.dns(target, "CNAME", { answers: [] });
    fixture.dns(target, "A", { answers: [a(target)] });
    fixture.dns(target, "AAAA", { answers: [] });
  }
  fixture.dns(sitePolicy, "TXT", { answers: [] });
  fixture.dns(ownerPolicy, "TXT", { answers: [txt(ownerPolicy, "v=DMARC1; p=reject; rua=mailto:dmarc@alpha.example")] });
  fixture.dns(selectorName, "TXT", { answers: [txt(selectorName, `v=DKIM1; k=ed25519; p=${ed25519FixtureKey}`)] });
}

it("exercises every lookup in the successful mail check", async () => {
  setWorkingRecords();
  const findings = await checkMail({ domain: site, selector: "s1" }, network.dns);
  expect(findings.map(({ status }) => status)).toEqual(["pass", "pass", "pass", "pass"]);
  expect(fixture.dnsCalls.map(({ name, type }) => question(name, type)).sort())
    .toEqual(lookups.map(({ name, type }) => question(name, type)).sort());
});

it.each(lookups.flatMap(lookup => [
  { ...lookup, failure: "timeout" as const },
  { ...lookup, failure: "SERVFAIL" as const },
]))("reports $kind unknown when $name $type returns $failure", async ({ kind, name, type, failure }) => {
  setWorkingRecords();
  fixture.dns(name, type, failure === "timeout" ? { drop: true } : { rcode: 2 });
  const findings = await checkMail({ domain: site, selector: "s1" }, network.dns);
  expect(findings.map(finding => finding.kind)).toEqual(["spf", "mx", "dmarc", "dkim"]);
  expect(findings.find(finding => finding.kind === kind)).toMatchObject({ status: "unknown", code: `${kind}_lookup_unknown` });
  expect(fixture.dnsCalls.filter(query => query.name === name && query.type === type).map(query => query.resolver)).toEqual([0, 1]);
});

it("does not make a DKIM lookup without a selector", async () => {
  setWorkingRecords();
  const findings = await checkMail({ domain: site }, network.dns);
  expect(findings.find(finding => finding.kind === "dkim")).toMatchObject({ status: "not_checked", code: "dkim_needs_selector" });
  expect(fixture.dnsCalls.some(query => query.name.includes("._domainkey."))).toBe(false);
});

it.each([
  { label: "100 KB TXT", text: `v=spf1 ${"x".repeat(100_000)} -all`, code: "spf_invalid" },
  { label: "control character", text: "v=spf1 include:alpha.example\u0000 -all", code: "spf_invalid" },
  { label: "HTML", text: "v=spf1 <script>example</script> -all", code: "spf_invalid" },
  { label: "include loop", text: "v=spf1 include:_spf.alpha.example -all", code: "spf_loop" },
])("handles a hostile $label as a normal finding", async ({ text, code }) => {
  const zone: MailZone = {
    [question(domain, "TXT")]: records(txt(domain, text)),
    [question(middle, "TXT")]: records(txt(middle, `v=spf1 include:${domain} -all`)),
  };
  const findings = await checkMail({ domain }, async (name, type) => ({ ok: true, value: zone[question(name, type)] ?? records() }));
  const result = findings.find(finding => finding.kind === "spf");
  expect(result).toMatchObject({ status: "problem", code });
  expect(result?.raw[0]?.length).toBeLessThanOrEqual(16_384);
  expect(result?.raw[0]?.includes(String.fromCharCode(0))).toBe(false);
});

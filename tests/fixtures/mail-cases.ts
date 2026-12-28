import type { Answer } from "dns-packet";
import type { MailFinding, MailInput, MailKind } from "../../packages/checks/src/mail";
import type { DnsResponse, DnsType } from "../../packages/checks/src/net";

export const domain = "alpha.example";
const spfHost = "_spf.alpha.example";
const mxHost = "mx.alpha.example";
const dmarcName = "_dmarc.alpha.example";
const dkimName = "s1._domainkey.alpha.example";
const report = "rua=mailto:dmarc@alpha.example";
const [rsa512, rsa1024, rsa2048] = [
  "MFwwDQYJKoZIhvcNAQEBBQADSwAwSAJBAM6LbzoVbx0QyMwF5z9ASnyKxhNbpyHvbrEw+9BRjWSlfOGqp7l33pVsZCPf2sqgV4OEZkXPvtEotnB23S5Mb3kCAwEAAQ==",
  "MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQDOYffhcZdfuJPfyIlfSl60RJ7jTQ5ZxCdxSZCKXCgBcxsv8QaG+Mrvz+hnleo9zvWXot9rxYDOf8Tysfx0se32NS/ofA3lawtdFl3R1P5iH7s0AA0OCP4NCUhJ2GqaEa2EbXqtEXfljlKAkq24GCFgC5MQiBK1dHlMa5HntvVo4wIDAQAB",
  "MIIBCgKCAQEAqoPlH7VUFcSKN8iGYxvdVpQRTI0AuU0T4rCVTBY1DBSw8GTMZemknI1yPXvdisRQTQ01EncxeBQKPhmneCaEb+LQLTPOLS5clQibV1t/JjUtCPZmixkSRbZQfFJTXuESVJyxUXX2+xS1YV1lERZfCZWtPPcqcHkbqiwFG0qnp1ulOGxFBVjjQDJFONQ8ieYtMXSv66Y14kTA9VOoJqCZ2E5Ev2ZU97Vgj1MsO4erul8ljhaUlRutDVo8HJlo85eO8HBwJ24moIn3Vpn4ILN8JrPHIMn6wAVZPtGMfhkQpiSg80qskHIzFBDM/iJADbdV1J2xLHAQf9iLGAWUWoTiBQIDAQAB",
] as const;
export const ed25519FixtureKey = "8w/dJhg2Qf77XJJqSHZsQdUO+xUc3WSleunnjZ4Voyk=";

export type MailZone = Record<string, DnsResponse>;
export type MailCase = {
  label: string;
  kind: MailKind;
  input: MailInput;
  zone: MailZone;
  expected: Partial<MailFinding> & Pick<MailFinding, "status" | "code">;
};

export const question = (name: string, type: DnsType) => `${name} ${type}`;
export const txt = (name: string, ...parts: string[]): Answer => ({ name, type: "TXT", data: parts.map(part => Buffer.from(part)) });
export const mx = (name: string, exchange: string, preference = 10): Answer => ({ name, type: "MX", data: { preference, exchange } });
export const a = (name: string): Answer => ({ name, type: "A", data: "93.184.216.34" });
export const aaaa = (name: string): Answer => ({ name, type: "AAAA", data: "2606:2800:220:1:248:1893:25c8:1946" });
export const cname = (name: string, target: string): Answer => ({ name, type: "CNAME", data: target });
export const records = (...answers: Answer[]): DnsResponse => ({ rcode: "NOERROR", answers });
export const missing: DnsResponse = { rcode: "NXDOMAIN", answers: [] };

function entry(
  label: string, kind: MailKind, zone: MailZone, status: MailFinding["status"], code: string,
  details: Partial<MailFinding> = {}, input: MailInput = { domain },
): MailCase {
  return { label, kind, zone, input, expected: { status, code, ...details } };
}

function spf(label: string, text: string[], status: MailFinding["status"], code: string, extra: MailZone = {}, details: Partial<MailFinding> = {}) {
  return entry(label, "spf", { [question(domain, "TXT")]: records(...text.map(value => txt(domain, value))), ...extra }, status, code, details);
}

function dmarc(label: string, text: string[], status: MailFinding["status"], code: string) {
  return entry(label, "dmarc", { [question(dmarcName, "TXT")]: records(...text.map(value => txt(dmarcName, value))) }, status, code);
}

function dkim(label: string, text: string[], status: MailFinding["status"], code: string, details: Partial<MailFinding> = {}) {
  return entry(label, "dkim", { [question(dkimName, "TXT")]: records(...text.map(value => txt(dkimName, value))) }, status, code, details, { domain, selector: "s1" });
}

function chain(depth: number, last: string): MailZone {
  const zone: MailZone = {};
  for (let link = 1; link <= depth; link++) {
    const name = `part${link}.alpha.example`;
    const policy = link < depth ? `v=spf1 include:part${link + 1}.alpha.example -all` : `v=spf1 ${last} -all`;
    zone[question(name, "TXT")] = records(txt(name, policy));
  }
  return zone;
}

const subdomain = "mail.alpha.example";
const inherited = (parent: string, owner = domain) => ({
  [question(`_dmarc.${owner}`, "TXT")]: records(txt(`_dmarc.${owner}`, `v=DMARC1; ${parent}`)),
});

export const mailCases: MailCase[] = [
  spf("SPF missing", [], "problem", "spf_missing"),
  spf("Unrelated TXT does not become SPF", ["site-verification=abc"], "problem", "spf_missing"),
  spf("Two SPF records", ["v=spf1 -all", "v=spf1 ~all"], "problem", "spf_multiple"),
  spf("Malformed mechanism", ["v=spf1 whatever -all"], "problem", "spf_invalid"),
  spf("Explicit allow all", ["v=spf1 +all"], "problem", "spf_all_open"),
  spf("Bare all allows every sender", ["v=spf1 all"], "problem", "spf_all_open"),
  spf("Neutral all", ["v=spf1 ?all"], "advice", "spf_all_neutral"),
  spf("No all or redirect", ["v=spf1 ip4:192.0.2.0/24"], "advice", "spf_all_missing"),
  spf("Soft fail", ["v=spf1 ~all"], "pass", "spf_valid"),
  spf("Hard fail", ["v=SPF1 -all"], "pass", "spf_valid"),
  spf("IP mechanisms consume no lookups", ["v=spf1 ip4:192.0.2.4 ip6:2001:db8::/32 -all"], "pass", "spf_valid", {}, { lookups: 0 }),
  spf("A, MX, PTR and exists count as lookups", ["v=spf1 a/24//64 mx:alpha.example ptr exists:check.alpha.example -all"], "pass", "spf_valid", {}, { lookups: 4 }),
  spf("Malformed IPv4 prefix", ["v=spf1 ip4:192.0.2.0/33 -all"], "problem", "spf_invalid"),
  spf("Malformed IPv6 network", ["v=spf1 ip6:192.0.2.0/24 -all"], "problem", "spf_invalid"),
  spf("Missing include host", ["v=spf1 include: -all"], "problem", "spf_invalid"),
  spf("Unknown modifier is ignored", ["v=spf1 foo=bar -all"], "pass", "spf_valid"),
  spf("Redirect inherits a hard fail", [`v=spf1 redirect=${spfHost}`], "pass", "spf_valid", { [question(spfHost, "TXT")]: records(txt(spfHost, "v=spf1 -all")) }, { lookups: 1 }),
  spf("Redirect inherits an open all", [`v=spf1 redirect=${spfHost}`], "problem", "spf_all_open", { [question(spfHost, "TXT")]: records(txt(spfHost, "v=spf1 +all")) }),
  spf("Positive include of open SPF", [`v=spf1 include:${spfHost} -all`], "problem", "spf_all_open", {
    [question(spfHost, "TXT")]: records(txt(spfHost, "v=spf1 +all")),
  }),
  spf("Negative include does not authorize everyone", [`v=spf1 -include:${spfHost} -all`], "pass", "spf_valid", {
    [question(spfHost, "TXT")]: records(txt(spfHost, "v=spf1 +all")),
  }),
  entry("Unrelated SPF TXT is ignored", "spf", { [question(domain, "TXT")]: records(txt(spfHost, "v=spf1 -all")) }, "problem", "spf_missing"),
  spf("Duplicate redirect", [`v=spf1 redirect=${spfHost} redirect=${spfHost}`], "problem", "spf_invalid"),
  spf("Nested includes reach exactly 10", ["v=spf1 include:part1.alpha.example -all"], "pass", "spf_valid", chain(9, "a"), { lookups: 10 }),
  spf("Nested includes reach 11", ["v=spf1 include:part1.alpha.example -all"], "problem", "spf_lookup_limit", chain(9, "a mx"), { lookups: 11 }),
  spf("An included domain without SPF is broken", [`v=spf1 include:${spfHost} -all`], "problem", "spf_include_invalid"),
  spf("Domain macro needs sender context", ["v=spf1 include:%{i}.alpha.example -all"], "unknown", "spf_lookup_unknown"),
  spf("Malformed macro in A mechanism", ["v=spf1 a:%{q}.alpha.example -all"], "problem", "spf_invalid"),
  entry("SPF joins DNS TXT fragments without added spaces", "spf", {
    [question(domain, "TXT")]: records(txt(domain, "v=sp", "f1 include:_spf.", "alpha.example ~all")),
    [question(spfHost, "TXT")]: records(txt(spfHost, "v=spf1 -all")),
  }, "pass", "spf_valid", { raw: ["v=spf1 include:_spf.alpha.example ~all"], parts: [
    { code: "version", value: "v=spf1" }, { code: "include", value: "include:_spf.alpha.example" }, { code: "all_softfail", value: "~all" },
  ] }),
  entry("MX missing means web fallback", "mx", {}, "advice", "mx_missing"),
  entry("Null MX declares no mail", "mx", { [question(domain, "MX")]: records(mx(domain, ".", 0)) }, "pass", "mx_no_mail"),
  entry("Null MX with a real host is broken", "mx", { [question(domain, "MX")]: records(mx(domain, ".", 0), mx(domain, mxHost)) }, "problem", "mx_invalid_null"),
  entry("Null MX must have zero preference", "mx", { [question(domain, "MX")]: records(mx(domain, ".")) }, "problem", "mx_invalid_null"),
  entry("MX cannot be an IPv4 address", "mx", { [question(domain, "MX")]: records(mx(domain, "192.0.2.4")) }, "problem", "mx_invalid_host"),
  entry("MX cannot be an IPv6 address", "mx", { [question(domain, "MX")]: records(mx(domain, "2001:db8::1")) }, "problem", "mx_invalid_host"),
  entry("MX host does not exist", "mx", { [question(domain, "MX")]: records(mx(domain, mxHost)), [question(mxHost, "A")]: missing }, "problem", "mx_no_address"),
  entry("MX host exists but has no address", "mx", { [question(domain, "MX")]: records(mx(domain, mxHost)) }, "problem", "mx_no_address"),
  entry("Unrelated address does not make MX valid", "mx", {
    [question(domain, "MX")]: records(mx(domain, mxHost)),
    [question(mxHost, "A")]: records(a("unrelated.alpha.example")),
  }, "problem", "mx_no_address"),
  entry("Unrelated MX record is ignored", "mx", {
    [question(domain, "MX")]: records(mx("unrelated.alpha.example", mxHost)),
  }, "advice", "mx_missing"),
  entry("MX IPv4 address", "mx", { [question(domain, "MX")]: records(mx(domain, mxHost)), [question(mxHost, "A")]: records(a(mxHost)) }, "pass", "mx_valid"),
  entry("MX IPv6 address", "mx", { [question(domain, "MX")]: records(mx(domain, mxHost)), [question(mxHost, "AAAA")]: records(aaaa(mxHost)) }, "pass", "mx_valid"),
  entry("MX alias", "mx", {
    [question(domain, "MX")]: records(mx(domain, mxHost)),
    [question(mxHost, "CNAME")]: records(cname(mxHost, domain)),
    [question(mxHost, "A")]: records(cname(mxHost, domain), a(domain)),
  }, "advice", "mx_alias"),
  dmarc("No DMARC", [], "problem", "dmarc_missing"),
  dmarc("Non-DMARC TXT is ignored", ["site-verification=abc"], "problem", "dmarc_missing"),
  dmarc("Two DMARC policies", ["v=DMARC1; p=none", "v=DMARC1; p=reject"], "problem", "dmarc_multiple"),
  dmarc("No p tag", [`v=DMARC1; ${report}`], "problem", "dmarc_invalid_policy"),
  dmarc("Unknown policy", [`v=DMARC1; p=block; ${report}`], "problem", "dmarc_invalid_policy"),
  dmarc("Duplicate policy tag", ["v=DMARC1; p=none; p=reject"], "problem", "dmarc_invalid_policy"),
  dmarc("Watch-only DMARC", [`v=DMARC1; p=none; ${report}`], "advice", "dmarc_watch_only"),
  dmarc("Policy without reports", ["v=DMARC1; p=reject"], "advice", "dmarc_no_reports"),
  dmarc("Reject with reports", [`v=DMARC1; p=reject; ${report};`], "pass", "dmarc_valid"),
  dmarc("Quarantine with reports", [`v=DMARC1; p=quarantine; ${report}`], "pass", "dmarc_valid"),
  entry("Subdomain inherits sp", "dmarc", inherited(`p=reject; sp=none; ${report}`), "advice", "dmarc_watch_only",
    { inheritedFrom: domain, policy: "none" }, { domain: subdomain }),
  entry("Subdomain inherits p when sp is absent", "dmarc", inherited(`p=quarantine; ${report}`), "pass", "dmarc_valid",
    { inheritedFrom: domain, policy: "quarantine" }, { domain: subdomain }),
  entry("Direct DMARC overrides parent", "dmarc", { ...inherited("p=reject"), [question(`_dmarc.${subdomain}`, "TXT")]: records(
    txt(`_dmarc.${subdomain}`, "v=DMARC1; p=none"),
  ) }, "advice", "dmarc_watch_only", { inheritedFrom: undefined, policy: "none" }, { domain: subdomain }),
  entry("Public suffix decides the organizational domain", "dmarc", inherited(`p=reject; ${report}`, "example.co.uk"), "pass", "dmarc_valid",
    { inheritedFrom: "example.co.uk", policy: "reject" }, { domain: "mail.example.co.uk" }),
  entry("DKIM needs a selector", "dkim", {}, "not_checked", "dkim_needs_selector"),
  dkim("DKIM record missing", [], "problem", "dkim_missing"),
  dkim("Revoked DKIM key is empty", ["v=DKIM1; p="], "problem", "dkim_empty_key"),
  dkim("DKIM record has no key tag", ["v=DKIM1; k=rsa"], "problem", "dkim_invalid_key"),
  dkim("DKIM invalid base64", ["v=DKIM1; p=garbage!!"], "problem", "dkim_invalid_key"),
  dkim("DKIM malformed DER", ["v=DKIM1; p=YXNkZg=="], "problem", "dkim_invalid_key"),
  dkim("Two DKIM records at the selector", ["v=DKIM1; p=", "v=DKIM1; p="], "problem", "dkim_multiple"),
  dkim("DKIM RSA 512 is a problem", [`v=DKIM1; p=${rsa512}`], "problem", "dkim_rsa_too_short", { keyBits: 512 }),
  dkim("DKIM RSA 1024 is advice", [`v=DKIM1; p=${rsa1024}`], "advice", "dkim_rsa_1024", { keyBits: 1024 }),
  dkim("DKIM RSA 2048 passes with the default key type", [`p=${rsa2048}`], "pass", "dkim_valid", { keyBits: 2048 }),
  dkim("DKIM accepts an Ed25519 public key", [`v=DKIM1; k=ed25519; p=${ed25519FixtureKey}`], "pass", "dkim_valid"),
  dkim("DKIM Ed25519 key has the wrong length", ["v=DKIM1; k=ed25519; p=YXNkZg=="], "problem", "dkim_invalid_key"),
  entry("DKIM key split across TXT strings", "dkim", {
    [question(dkimName, "TXT")]: records(txt(dkimName, "v=DKIM1; p=", rsa2048.slice(0, 160), rsa2048.slice(160))),
  }, "pass", "dkim_valid", { keyBits: 2048 }, { domain, selector: "S1" }),
];

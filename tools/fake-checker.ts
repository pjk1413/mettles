import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { sameSecret } from "../packages/base/src";
import { ed25519FixtureKey } from "../tests/fixtures/mail-cases";
import { receiveFixtureLead } from "./fake-inbound";
import { formSiteFixture } from "../tests/fixtures/form-site";
import { fakeSlack } from "./fake-slack";
import { fixtureInternet } from "../tests/fixtures/internet";

if (process.env.FAKE_SERVICES !== "1") throw new Error("The loopback checker requires FAKE_SERVICES=1.");
const enableControl = process.argv.includes("--control");
if (enableControl && process.env.NODE_ENV !== "test") throw new Error("Fixture controls require NODE_ENV=test.");
const fixture = await fixtureInternet();
const htmlHeaders: Record<string, string> = {
      "content-type": "text/html",
      "content-security-policy": "default-src 'self'; frame-ancestors 'none'",
      "x-content-type-options": "nosniff",
      "referrer-policy": "strict-origin-when-cross-origin",
      "permissions-policy": "camera=()",
};
const sites = ["alpha.example", "beta.example", "northpine.example", "www.northpine.example"];
const alternateHeaders: Record<string, string> = {
  "content-type": "text/html",
  "content-security-policy": htmlHeaders["content-security-policy"]!,
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "strict-transport-security": "max-age=31536000",
};
let securityHeaders = htmlHeaders;
let betaRedirect = "https://beta.example/";
let alternateCertificate: string | undefined;
for (const name of sites) {
  fixture.dns(name, "TXT", { answers: [{ name, type: "TXT", data: [Buffer.from("v=spf1 -all")] }] });
  fixture.dns(name, "MX", { answers: [{ name, type: "MX", data: { preference: 0, exchange: "." } }] });
  const servers = ["ns1.alpha.example", "ns2.alpha.example"];
  fixture.dns(name, "NS", { answers: servers.map(data => ({ name, type: "NS", data })) });
  fixture.dns(name, "SOA", { answers: [{
    name, type: "SOA", data: { mname: servers[0]!, rname: "hostmaster.alpha.example", serial: 1, refresh: 3600, retry: 600, expire: 7200, minimum: 60 },
  }] });
  fixture.web(name, "/", request => request.servername ? {
    delayMs: 80,
    headers: name === "alpha.example" ? securityHeaders
      : name === "beta.example" ? { ...htmlHeaders, "strict-transport-security": "max-age=31536000" } : htmlHeaders,
    body: name === "beta.example" ? '<a href="/contact">Contact</a>'
      : '<a href="/hours-2025">Holiday hours</a><a href="/contact">Contact</a><a href="https://beta.example/maps">Find us on the map</a>',
  } : { delayMs: 80, status: 301, headers: { location: name === "beta.example" ? betaRedirect : `https://${name}/` } });
  fixture.web(name, "/hours-2025", { status: 404 });
}
fixture.dns("ns1.alpha.example", "A", { answers: [{ name: "ns1.alpha.example", type: "A", data: "93.184.216.34" }] });
fixture.dns("ns2.alpha.example", "A", { answers: [{ name: "ns2.alpha.example", type: "A", data: "93.184.216.35" }] });
for (const name of ["ns1.alpha.example", "ns2.alpha.example"]) fixture.dns(name, "AAAA", { answers: [] });
fixture.dns("_dmarc.beta.example", "TXT", { answers: [{
  name: "_dmarc.beta.example", type: "TXT", data: [Buffer.from("v=DMARC1; p=reject; rua=mailto:dmarc@beta.example")],
}] });
fixture.web("beta.example", "/maps", { status: 403 });

const dkimName = "s1._domainkey.alpha.example";
fixture.dns(dkimName, "TXT", { answers: [{ name: dkimName, type: "TXT", data: [Buffer.from(`v=DKIM1; k=ed25519; p=${ed25519FixtureKey}`)] }] });
const hostile = "html.example";
const injectedText = "<img src=x onerror=window.fixtureInjected=1>";
fixture.dns(hostile, "TXT", { answers: [{ name: hostile, type: "TXT", data: [Buffer.from(`v=spf1 ${injectedText} -all`)] }] });
fixture.web(hostile, "/", {
  headers: { "content-type": "text/html" },
  body: '<title>Title &lt;img src=x onerror=window.fixtureInjected=1&gt;</title><a href="/missing">Link &lt;img src=x onerror=window.fixtureInjected=1&gt;</a>',
});
fixture.web(hostile, "/missing", { status: 404 });

const controlPaths = [
  "/dmarc/present", "/dmarc/missing", "/dmarc/unavailable", "/mx/normal", "/mx/changed", "/mx/default",
  "/links-watch/normal", "/links-watch/broken", "/links-watch/one-broken", "/links-watch/unavailable",
  "/security/normal", "/security/weakened", "/security/default",
  "/redirect-watch/normal", "/redirect-watch/changed",
  "/availability-watch/normal", "/availability-watch/down",
  "/certificate-watch/normal", "/certificate-watch/wrong",
];

const slack = fakeSlack();
const formSite = enableControl ? formSiteFixture(fixture, receiveFixtureLead) : undefined;
const webhookCalls = () => fixture.webCalls.filter(call => call.path === "/receive-mettles" && call.post).map(call => call.post);
if (enableControl) fixture.web("beta.example", "/receive-mettles", { status: 204 });

const control = enableControl ? createServer((request, response) => {
  if (slack.handle(request, response)) return;
  const token = request.headers["x-checker-token"]?.toString();
  if (!sameSecret(token, process.env.CHECKER_TOKEN ?? "")) return void response.writeHead(401).end();
  if (request.method === "GET" && request.url === "/forms-fixture/requests") {
    const calls = fixture.webCalls.filter(call => call.path.startsWith("/forms/"));
    return void response.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ calls, leads: formSite?.leads }));
  }
  if (request.method === "POST" && request.url?.startsWith("/forms-fixture/")) {
    const mode = request.url.slice("/forms-fixture/".length);
    if (mode === "reset") formSite?.reset();
    else if (mode === "deliver" || mode === "miss" || mode === "down" || mode === "reject") formSite?.mode(mode);
    else return void response.writeHead(404).end();
    return void response.writeHead(204).end();
  }
  if (request.method === "GET" && request.url === "/slack-fixture/messages") {
    return void response.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(slack.posts));
  }
  if (request.method === "GET" && request.url === "/webhook-fixture/messages") {
    return void response.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(webhookCalls()));
  }
  if (request.method === "POST" && request.url === "/slack-fixture/revoke") {
    slack.revoke();
    return void response.writeHead(204).end();
  }
  if (request.method === "POST" && request.url === "/slack-fixture/reset") {
    slack.reset();
    return void response.writeHead(204).end();
  }
  if (request.method === "POST" && (request.url === "/webhook-fixture/fail" || request.url === "/webhook-fixture/default")) {
    fixture.web("beta.example", "/receive-mettles", { status: request.url.endsWith("/fail") ? 503 : 204 });
    return void response.writeHead(204).end();
  }
  if (request.method === "POST" && request.url === "/proof/reset") {
    fixture.dns("_mettles.alpha.example", "TXT", { answers: [] });
    fixture.web("alpha.example", "/.well-known/mettles.txt", { status: 404 });
    return void response.writeHead(204).end();
  }
  if (request.method === "POST" && (request.url === "/proof/dns" || request.url === "/proof/file")) {
    let token = "";
    request.setEncoding("utf8");
    request.on("data", (chunk: string) => {
      token += chunk;
      if (token.length > 40) request.destroy();
    });
    request.on("end", () => {
      if (!/^[a-f0-9]{40}$/u.test(token)) return void response.writeHead(400).end();
      if (request.url === "/proof/dns") {
        const name = "_mettles.alpha.example";
        fixture.dns(name, "TXT", { answers: [{ name, type: "TXT", data: [Buffer.from(`mettles-site=${token}`)] }] });
      } else {
        fixture.web("alpha.example", "/.well-known/mettles.txt", { body: token + "\n" });
      }
      response.writeHead(204).end();
    });
    return;
  }
  if (request.method !== "POST" || !controlPaths.includes(request.url ?? "")) {
    return void response.writeHead(404).end();
  }
  if (request.url?.startsWith("/redirect-watch/")) {
    betaRedirect = request.url.endsWith("/changed") ? "https://alpha.example/" : "https://beta.example/";
    return void response.writeHead(204).end();
  }
  if (request.url?.startsWith("/availability-watch/")) {
    fixture.web("gamma.example", "/", { status: request.url.endsWith("/down") ? 503 : 200 });
    return void response.writeHead(204).end();
  }
  if (request.url?.startsWith("/certificate-watch/")) {
    const wrongName = request.url.endsWith("/wrong");
    if (wrongName) alternateCertificate ??= execFileSync("openssl", [
      "req", "-new", "-x509", "-key", fileURLToPath(new URL("../tests/fixtures/internet/fixture-key.pem", import.meta.url)),
      "-days", "30", "-subj", "/CN=wrong.example",
    ], { encoding: "utf8" });
    fixture.certificate("beta.example", wrongName ? alternateCertificate : undefined);
    return void response.writeHead(204).end();
  }
  if (request.url?.startsWith("/security/")) {
    if (request.url === "/security/weakened") {
      securityHeaders = {
        "content-type": "text/html",
        "content-security-policy": "default-src 'self'; frame-ancestors *",
        "referrer-policy": "strict-origin-when-cross-origin",
        "strict-transport-security": "max-age=7776000",
      };
    } else {
      securityHeaders = request.url === "/security/normal" ? alternateHeaders : htmlHeaders;
    }
    return void response.writeHead(204).end();
  }
  if (request.url?.startsWith("/links-watch/")) {
    const domain = "alpha.example";
    const broken = request.url === "/links-watch/broken";
    const unavailable = request.url === "/links-watch/unavailable";
    fixture.web(domain, "/hub", unavailable ? { status: 503 } : {
      headers: htmlHeaders,
      body: '<title>Visitor links</title><a href="/files/menu-fall.pdf">Download the menu</a><a href="/watch-book">Book a table</a><a href="/about">Our story</a><a href="/private-guide">Private guide</a><a href="/skipped">Skipped</a><a href="/logout">Log out</a>',
    });
    if (!unavailable) {
      fixture.web(domain, "/files/menu-fall.pdf", { status: broken || request.url === "/links-watch/one-broken" ? 404 : 200 });
      fixture.web(domain, "/watch-book", { status: 302, headers: { location: broken ? "http://gamma.example/parked" : "http://beta.example/tables" } });
      fixture.web(domain, "/private-guide", { status: 403 });
    }
    return void response.writeHead(204).end();
  }
  if (request.url?.startsWith("/mx/")) {
    const name = "alpha.example";
    const exchange = request.url === "/mx/changed" ? "gamma.example" : request.url === "/mx/normal" ? "beta.example" : ".";
    fixture.dns(name, "MX", { answers: [{ name, type: "MX", data: { preference: exchange === "." ? 0 : 10, exchange } }] });
    return void response.writeHead(204).end();
  }
  const name = "_dmarc.alpha.example";
  fixture.dns(name, "TXT", request.url === "/dmarc/unavailable" ? { rcode: 2 } : { answers: request.url === "/dmarc/present" ? [{
    name, type: "TXT", data: [Buffer.from("v=DMARC1; p=reject; rua=mailto:dmarc@alpha.example")],
  }] : [] });
  response.writeHead(204).end();
}).listen(4413, "127.0.0.1") : undefined;
if (control) await once(control, "listening");

const args = process.argv.includes("--source")
  ? ["--watch", "--import", "tsx", "apps/checker/src/main.ts"]
  : ["apps/checker/dist/main.js"];
const child = spawn(process.execPath, args, { stdio: "inherit", env: { ...process.env, FIXTURE_INTERNET: "1" } });
const stop = () => { child.kill(); };
process.once("SIGTERM", stop);
process.once("SIGINT", stop);
try {
  const [code] = await once(child, "exit");
  process.exitCode = code ?? 0;
} finally {
  process.removeListener("SIGTERM", stop);
  process.removeListener("SIGINT", stop);
  if (control) {
    control.closeAllConnections();
    await new Promise<void>(resolve => control.close(() => resolve()));
  }
  await fixture.close();
}

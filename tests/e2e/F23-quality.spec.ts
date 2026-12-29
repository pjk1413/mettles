import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { fixtureControl, longDomain, seedQuality } from "../setup/quality-fixture";
import { sitesOrigin } from "../setup/sites-browser";
import { webPages } from "../setup/web-pages";

const publicPaths = [
  "/", "/dkim", "/dmarc", "/forgot", "/forgot/sent", "/guides/dmarc", "/guides/spf", "/mx",
  "/notify", "/notify/done", "/pricing", "/privacy", "/signin", "/signup", "/signup/resend", "/signup/sent",
  "/support", "/terms", "/unavailable", "/watch",
];
const appPaths = [
  "/app", "/app/jobs", "/app/jobs/add", "/app/reports", "/app/settings/account", "/app/settings/alerts",
  "/app/settings/billing", "/app/settings/connect", "/app/sites", "/app/sites/add", "/app/sites/remove",
  "/plan", "/plan/done",
];

const screenForPath: Record<string, string> = {
  "/": "Main", "/dkim": "GuideDKIM", "/dmarc": "Guide", "/forgot": "Forgot", "/forgot/sent": "ResetSent",
  "/guides/spf": "GuideSPF", "/mx": "GuideMX", "/notify": "Notify", "/notify/done": "NotifyDone",
  "/pricing": "Pricing", "/privacy": "Privacy", "/reset": "Reset", "/signin": "SignIn", "/signup": "Signup",
  "/signup/sent": "VerifySent", "/support": "Support", "/terms": "Terms", "/watch": "Watch",
  "/r/[key]": "CheckAll",
};
const toolScreens: Record<string, string> = { mail: "Result", domain: "CheckDomain", links: "CheckLinks", security: "CheckSecurity" };
const placeholders = new Set(Object.values(JSON.parse(readFileSync("packages/core/src/pending-text.json", "utf8")) as Record<string, string>));

type Route = { path: string; url: string };
function routes(data: Awaited<ReturnType<typeof seedQuality>>): Route[] {
  const url = (path: string) => sitesOrigin + path;
  const domain = "/app/sites/[domain]";
  const staticRoutes = [...publicPaths, ...appPaths].map(path => ({ path, url: url(path) }));
  const instances: Array<[string, string]> = [
    ["/alert/[key]", data.alert], ["/confirm-email", data.confirm], ["/reset", data.reset], ["/verify", data.verify],
    ["/report/[key]", data.report], ["/r/[key]", data.result],
    ...["mail", "domain", "links", "security"].map(tool => ["/r/[key]/[tool]", data.result + "/" + tool] as [string, string]),
    ["/plan/fake/[id]", url(data.checkout)], ["/plan/fake/receipt/[id]", url(data.checkout.replace("/fake/", "/fake/receipt/"))],
    [domain, data.site], [domain, data.long.site], [domain + "/links", data.links],
    [domain + "/links/add", data.site + "/links/add"], [domain + "/security", data.site + "/security"], [domain + "/prove", data.site + "/prove"],
    [domain + "/forms/add", data.site + "/forms/add"], [domain + "/forms/[id]", data.form], [domain + "/forms/[id]/edit", data.form + "/edit"],
    ["/app/jobs/[id]", data.job], ["/app/jobs/[id]/edit", data.job + "/edit"],
    ["/app/jobs/[id]", data.shortJob], ["/app/jobs/[id]/edit", data.shortJob + "/edit"],
    [domain + "/links", data.long.site + "/links?page=" + data.long.linkId],
    [domain + "/links/add", data.long.site + "/links/add"],
    [domain + "/security", data.long.site + "/security"], [domain + "/prove", data.long.site + "/prove"],
    [domain + "/forms/add", data.long.site + "/forms/add"],
    [domain + "/forms/[id]", data.long.site + "/forms/" + data.long.formId],
    [domain + "/forms/[id]/edit", data.long.site + "/forms/" + data.long.formId + "/edit"],
  ];
  return [...staticRoutes, ...instances.map(([path, address]) => ({ path, url: address }))];
}

async function pageShape(page: Page, phone: boolean) {
  return page.evaluate(onPhone => {
    const client = document.documentElement.clientWidth;
    const targets = document.querySelectorAll<HTMLElement>("a[href],button,input,select,textarea,summary");
    const label = (node: HTMLElement) => {
      const text = node.getAttribute("aria-label") ?? node.textContent?.trim().replace(/\s+/gu, " ");
      return `${node.tagName.toLowerCase()} ${text?.slice(0, 48) || node.getAttribute("name") || node.id || ""}`;
    };
    const visible = (node: HTMLElement) => node.getClientRects().length > 0 && getComputedStyle(node).visibility === "visible";
    const touch: string[] = [];
    const dead: string[] = [];
    const clipped: string[] = [];
    for (const node of targets) {
      if (!visible(node) || node.hasAttribute("disabled") || node.closest("[inert]")) continue;
      const control = node as HTMLInputElement;
      if (onPhone) {
        const hit = control.labels?.[0] && ["checkbox", "radio"].includes(control.type) ? control.labels[0] : node;
        const { width, height } = hit.getBoundingClientRect();
        if (width < 43.5 || height < 43.5) touch.push(`${label(node)} (${Math.round(width)}×${Math.round(height)})`);
      }
      if (node instanceof HTMLButtonElement && node.type === "submit" && !node.form) dead.push(label(node));
      if (node instanceof HTMLButtonElement && node.type === "button" && !node.onclick &&
        !node.hasAttribute("popovertarget") && !node.hasAttribute("commandfor")) dead.push(label(node));
      if (node instanceof HTMLAnchorElement && node.getAttribute("href") === "#") dead.push(label(node));
    }
    for (const element of document.querySelectorAll<HTMLElement>("main h1, main h2, main h3, main p, main a, main td, main th, main code, main strong")) {
      if (!visible(element)) continue;
      const style = getComputedStyle(element);
      if (["hidden", "clip"].includes(style.overflowX) && element.scrollWidth > element.clientWidth + 1) clipped.push(label(element));
    }
    const links = Array.from(document.querySelectorAll<HTMLAnchorElement>("a[href]"), link => link.href);
    const overflow = document.documentElement.scrollWidth - client;
    const pending = document.body.innerText.match(/\[[A-Z][A-Z ]*\]/gu) ?? [];
    return { touch, dead, clipped, links, overflow, pending };
  }, phone);
}

async function crawl(page: Page, links: Set<string>) {
  const failures: string[] = [];
  for (const raw of links) {
    const target = new URL(raw);
    if (target.origin !== sitesOrigin && target.origin !== "http://localhost:4410") continue;
    const { hash } = target;
    target.hash = "";
    const response = await page.request.get(target.href);
    if (response.status() >= 400) failures.push(`${target.pathname} returned ${response.status()}`);
    else if (hash && !(await response.text()).includes(`id="${decodeURIComponent(hash.slice(1))}"`)) {
      failures.push(`${target.pathname}${hash} is missing`);
    }
    await response.dispose();
  }
  return failures;
}

async function captureAuditedScreen(page: Page, info: TestInfo, width: number, screen: string) {
  if (process.env.METTLES_F23_CAPTURE !== "1" || width === 320) return;
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: info.outputPath(`${screen}-${info.project.name}.png`), fullPage: true, scale: "css" });
}

test("all pages fit their viewports, pass axe, and link to live destinations", async ({ page }, info) => {
  test.setTimeout(240_000);
  const data = await seedQuality(page, info.project.name === "phone" ? "192.0.2.221" : "192.0.2.222");
  const entries = routes(data);
  expect([...new Set(entries.map(entry => entry.path))].sort()).toEqual(webPages().sort());
  const issues = new Set<string>();
  const links = new Set<string>();
  const widths = info.project.name === "phone" ? [320, 390] : [1280];
  for (const width of widths) {
    await page.setViewportSize({ width, height: width < 600 ? 844 : 900 });
    for (const entry of entries) {
      const identifier = entry.url.includes(longDomain) ? `${entry.path} (long site)` : entry.path;
      await test.step(`${width} px ${identifier}`, async () => {
        const response = await page.goto(entry.url);
        expect(response?.status(), entry.path).toBe(200);
        await expect(page.getByRole("heading", { level: 1 }).filter({ hasNotText: "Loading your sites" })).toBeVisible();
        await page.evaluate(() => document.fonts.ready);
        const shape = await pageShape(page, width < 600);
        if (shape.overflow > 1) issues.add(`${width} ${identifier} overflows by ${shape.overflow}px`);
        for (const clipped of shape.clipped) issues.add(`${width} ${identifier} cuts ${clipped}`);
        for (const touch of shape.touch) issues.add(`${width} ${identifier} target ${touch}`);
        for (const dead of shape.dead) issues.add(`${width} ${identifier} unwired ${dead}`);
        for (const text of shape.pending) if (!placeholders.has(text)) issues.add(`${identifier} unregistered copy ${text}`);
        for (const link of shape.links) links.add(link);
        const result = await new AxeBuilder({ page }).analyze();
        for (const violation of result.violations) {
          issues.add(`${width} ${identifier} axe ${violation.id} ${violation.nodes.map(node => node.target.join(" ")).join(", ")}`);
        }
        const screen = entry.url === data.site ? "SiteTidewater" : entry.path === "/r/[key]/[tool]"
          ? toolScreens[new URL(entry.url).pathname.split("/").at(-1)!] : screenForPath[entry.path];
        if (screen === "SiteTidewater") {
          await expect(page.getByRole("listitem").filter({ has: page.getByText("Links", { exact: true }) })).toContainText("couldn’t be checked");
        }
        if (screen) await captureAuditedScreen(page, info, width, screen);
      });
    }
  }
  for (const failure of await crawl(page, links)) issues.add(failure);
  await info.attach("quality-audit", { body: JSON.stringify([...issues], null, 2), contentType: "application/json" });
  await fixtureControl(page.request, "/proof/reset");
  await fixtureControl(page.request, "/dmarc/missing");
  await fixtureControl(page.request, "/mx/default");
  expect([...issues]).toEqual([]);
});

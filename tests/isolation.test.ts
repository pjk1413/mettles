import { readdirSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { payForSites, reviewSites, sitesAccount, sitesOrigin } from "./setup/sites-browser";

type RouteCase = {
  statuses: number[];
  method?: "POST";
  data?: Record<string, string>;
};
const publicPages = [
  "/", "/confirm-email", "/dkim", "/dmarc", "/forgot", "/guides/dmarc", "/guides/spf", "/mx", "/notify", "/notify/done",
  "/privacy", "/pricing", "/robots.txt", "/signin", "/signup", "/signup/resend", "/sitemap.xml",
  "/support", "/terms", "/unavailable", "/watch",
];
const accountPages = ["/app", "/app/settings/billing", "/app/settings/alerts", "/app/settings/connect", "/app/settings/account", "/app/sites", "/app/sites/add", "/app/sites/remove",
  "/app/jobs", "/app/jobs/add", "/app/reports", "/plan", "/plan/done"];

const cases: Record<string, RouteCase> = {
  ...Object.fromEntries(publicPages.map(path => [path, { statuses: [200] }])),
  ...Object.fromEntries(accountPages.map(path => [path, { statuses: [200] }])),
  "/forgot/sent": { statuses: [307] },
  "/signup/sent": { statuses: [200, 307] },
  "/verify": { statuses: [200] },
  "/reset": { statuses: [200] },
  "/api/health": { statuses: [200] },
  "/api/account/export": { statuses: [200] },
  "/api/checks": { method: "POST", data: { domain: "" }, statuses: [400] },
  "/api/checks/[key]/[tool]": { method: "POST", statuses: [404] },
  "/api/launch-list": { method: "POST", data: { email: "invalid" }, statuses: [400] },
  "/api/stripe/webhook": { method: "POST", statuses: [400] },
  "/api/inbound/forms": { method: "POST", statuses: [400] },
  "/app/sites/[domain]": { statuses: [404] },
  "/app/sites/[domain]/links": { statuses: [404] },
  "/app/sites/[domain]/links/add": { statuses: [404] },
  "/app/sites/[domain]/security": { statuses: [404] },
  "/app/sites/[domain]/prove": { statuses: [404] },
  "/app/sites/[domain]/forms/add": { statuses: [404] },
  "/app/sites/[domain]/forms/[id]": { statuses: [404] },
  "/app/sites/[domain]/forms/[id]/edit": { statuses: [404] },
  "/app/jobs/[id]": { statuses: [404] },
  "/app/jobs/[id]/edit": { statuses: [404] },
  "/ping/[key]": { statuses: [404] },
  "/app/settings/connect/slack/callback": { statuses: [303] },
  "/plan/fake/[id]": { statuses: [404] },
  "/plan/fake/receipt/[id]": { statuses: [404] },
  "/alert/[key]": { statuses: [404] },
  "/r/[key]": { statuses: [404] },
  "/r/[key]/[tool]": { statuses: [404] },
  "/report/[key]": { statuses: [404] },
};

function implementedRoutes(directory: string, parts: string[] = []): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return implementedRoutes(path, /^\(.+\)$/u.test(entry.name) ? parts : [...parts, entry.name]);
    if (/^(page|route)\.[jt]sx?$/u.test(entry.name)) return [`/${parts.join("/")}`];
    const metadata = /^(robots|sitemap)\.[jt]s$/u.exec(entry.name);
    if (metadata) return [`/${[...parts, metadata[1] + (metadata[1] === "robots" ? ".txt" : ".xml")].join("/")}`];
    return [];
  });
}

test("every implemented web page and API has a workspace-isolation expectation", () => {
  expect(Object.keys(cases).sort()).toEqual(implementedRoutes("apps/web/app").sort());
});

test("customer B cannot read or remove customer A's sites, checkout or receipt", async ({ page, browser }, info) => {
  const suffix = info.project.name === "phone" ? 0 : 1;
  await sitesAccount(page, `192.0.2.${115 + suffix}`);
  const checkout = await payForSites(page, "Agency");
  const receipt = checkout.replace("/fake/", "/fake/receipt/");
  await page.goto(sitesOrigin + "/app/sites/add");
  const domain = `private-${randomUUID().slice(0, 8)}.example`;
  await reviewSites(page, domain);
  await page.getByRole("button", { name: "Watch 1 site" }).click();
  await expect(page).toHaveURL(sitesOrigin + "/app/sites");
  const jobName = `Private backup ${randomUUID().slice(0, 8)}`;
  await page.goto(sitesOrigin + "/app/jobs/add");
  await page.getByLabel("Name", { exact: true }).fill(jobName);
  await page.getByRole("button", { name: "Save job" }).click();
  const jobLink = page.getByRole("link", { name: "Open this job" });
  await expect(jobLink).toBeVisible();
  const jobId = (await jobLink.getAttribute("href"))!.split("/").at(-1)!;

  const other = await browser.newContext();
  try {
    const visitor = await other.newPage();
    await sitesAccount(visitor, `192.0.2.${117 + suffix}`);
    await payForSites(visitor, "Solo");

    // Public and capability routes must not acquire workspace access from a signed-in cookie.
    for (const [route, expected] of Object.entries(cases)) {
      const path = route === "/plan/fake/[id]" ? checkout : route === "/plan/fake/receipt/[id]" ? receipt
        : route.replace("[key]", "missing-share-key").replace("[tool]", "mail").replace("[domain]", domain).replace("[id]", jobId);
      const response = await other.request.fetch(sitesOrigin + path, {
        method: expected.method ?? "GET", data: expected.data, maxRedirects: 0,
      });
      expect(expected.statuses, path).toContain(response.status());
      if (route.startsWith("/app/sites/[domain]")) {
        // Next's 404 payload contains the URL supplied in the request, but no site data.
        const body = await response.text();
        expect(body, path).not.toContain("Everything we check");
        expect(body, path).not.toContain("Links on the home page");
        expect(body, path).not.toContain("Check the links on a page");
        expect(body, path).not.toContain("What it does");
        expect(body, path).not.toContain("Add this DNS record");
      } else if (path.startsWith("/app")) {
        const body = await response.text();
        expect(body, path).not.toContain(domain);
        expect(body, path).not.toContain(jobName);
      }
      await response.dispose();
    }

    const removal = sitesOrigin + "/app/sites/remove";
    await page.goto(removal);
    const choice = page.getByRole("checkbox", { name: new RegExp(domain.replaceAll(".", "\\."), "u") });
    const foreignId = await choice.getAttribute("value");
    expect(foreignId).toBeTruthy();
    await choice.check();
    await page.getByText("Remove 1 site", { exact: true }).click();
    const request = page.waitForRequest(outgoing => outgoing.method() === "POST" && outgoing.url() === removal);
    await page.route(removal, route => route.request().method() === "POST" ? route.abort() : route.continue());
    await page.getByRole("button", { name: "Remove 1 site now" }).click();
    const original = await request;
    const headers = await original.allHeaders();
    const body = original.postDataBuffer()!;
    const removeAsB = (data: Buffer) => other.request.post(removal, {
      data, maxRedirects: 0,
      headers: {
        origin: sitesOrigin, accept: "text/x-component", "content-type": headers["content-type"]!,
        "next-action": headers["next-action"]!, "next-router-state-tree": headers["next-router-state-tree"]!,
      },
    });
    expect(body.toString()).toContain(foreignId);
    expect((await removeAsB(body)).status()).toBe(404);
    const unknown = Buffer.from(body.toString().replaceAll(foreignId!, randomUUID()));
    expect((await removeAsB(unknown)).status()).toBe(404);

    await page.goto(sitesOrigin + "/app/sites");
    await expect(page.getByRole("table", { name: "Sites" }).getByText(domain, { exact: true })).toBeVisible();
    await visitor.goto(sitesOrigin + "/app/sites");
    await expect(visitor.getByText("No sites yet.")).toBeVisible();

    const links = sitesOrigin + `/app/sites/${domain}/links`;
    await page.goto(links + "/add");
    await page.getByRole("button", { name: "Start checking" }).click();
    await expect(page).toHaveURL(/\/links\/add\?page=[0-9a-f-]+$/u);
    const foreignPage = new URL(page.url()).searchParams.get("page");
    expect(foreignPage).toBeTruthy();
    await visitor.goto(sitesOrigin + "/app/sites/add");
    await reviewSites(visitor, domain);
    await visitor.getByRole("button", { name: "Watch 1 site" }).click();
    await expect(visitor).toHaveURL(sitesOrigin + "/app/sites");
    const privatePage = await other.request.get(links + `?page=${foreignPage}`);
    expect(privatePage.status()).toBe(404);
    await privatePage.dispose();
    await visitor.goto(links);
    await expect(visitor.getByRole("heading", { name: "No pages yet" })).toBeVisible();
  } finally {
    await other.close();
  }
});

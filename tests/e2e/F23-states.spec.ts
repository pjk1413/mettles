import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page, type TestInfo } from "@playwright/test";
import postgres from "postgres";
import { fixtureControl, qualityTick } from "../setup/quality-fixture";
import { payForSites, reviewSites, sitesAccount, sitesOrigin } from "../setup/sites-browser";

async function capture(page: Page, info: TestInfo, name: string) {
  if (process.env.METTLES_F23_CAPTURE !== "1") return;
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: info.outputPath(`${name}-${info.project.name}.png`), fullPage: true, scale: "css" });
}

test("shows empty lists, a loading list, a refused form and missing proof in their actual states", async ({ page, request }, info) => {
  test.setTimeout(60_000);
  await sitesAccount(page, info.project.name === "phone" ? "192.0.2.225" : "192.0.2.226");
  await page.goto(sitesOrigin + "/app/jobs");
  await expect(page.getByRole("heading", { name: "No jobs yet" })).toBeVisible();
  await capture(page, info, "NoJobs");
  await payForSites(page, "Solo");
  await page.goto(sitesOrigin + "/app/sites/add");
  await reviewSites(page, "alpha.example");
  await page.getByRole("button", { name: "Watch 1 site", exact: true }).click();
  await expect(page).toHaveURL(sitesOrigin + "/app/sites");

  const sql = postgres(process.env.TEST_DATABASE_URL!, { max: 1 });
  let ready = () => {};
  let release = () => {};
  const locked = new Promise<void>(resolve => { ready = resolve; });
  const wait = new Promise<void>(resolve => { release = resolve; });
  const hold = sql.begin(async tx => {
    await tx`lock table sites in access exclusive mode`;
    ready();
    await wait;
  });
  try {
    await locked;
    await page.goto(sitesOrigin + "/app/sites", { waitUntil: "commit" });
    await expect(page.getByRole("status").filter({ hasText: "Loading your sites" })).toBeVisible();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await capture(page, info, "LoadingSites");
  } finally {
    release();
    await hold;
    await sql.end();
  }
  await expect(page.getByRole("table", { name: "Sites" })).toBeVisible();
  const site = sitesOrigin + "/app/sites/alpha.example";
  await page.goto(site);
  await expect(page.getByRole("listitem").filter({ hasText: "No forms yet" })).toContainText("Forms");
  await capture(page, info, "NoForms");
  await page.goto(site + "/links");
  await expect(page.getByRole("heading", { name: "No pages yet" })).toBeVisible();
  await capture(page, info, "NoPages");

  await page.goto(site + "/forms/add");
  await page.getByLabel("Page address", { exact: true }).fill("https://alpha.example/forms/captcha");
  await page.getByRole("button", { name: "Read page", exact: true }).click();
  await expect(page.getByText("This form has a CAPTCHA.", { exact: false })).toBeVisible();
  await expect(page.getByRole("button", { name: "Save this form" })).toHaveCount(0);
  await capture(page, info, "FormCAPTCHA");

  await fixtureControl(request, "/proof/reset");
  await page.goto(site + "/prove");
  await page.getByRole("button", { name: "Get proof value", exact: true }).click();
  await page.getByRole("button", { name: "Check now", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("We didn’t find the record");
  await capture(page, info, "MissingProof");
});

test("shows an unavailable DMARC lookup and offers retry when page data is unavailable", async ({ page, browser, request }, info) => {
  await fixtureControl(request, "/dmarc/unavailable");
  try {
    const headers = { "x-forwarded-for": info.project.name === "phone" ? "192.0.2.227" : "192.0.2.228" };
    const created = await request.post("/api/checks", { data: { domain: "alpha.example" }, headers });
    expect(created.status()).toBe(201);
    const { href } = await created.json();
    await qualityTick(request);
    await page.goto("http://localhost:4410" + href + "/mail");
    await expect(page.getByRole("heading", { name: "We couldn't check DMARC Couldn't be checked", exact: true })).toBeVisible();
    await capture(page, info, "UnknownDMARC");
  } finally {
    await fixtureControl(request, "/dmarc/missing");
  }

  const unavailable = "http://localhost:4419";
  const context = await browser.newContext({ viewport: page.viewportSize()! });
  try {
    await context.addCookies([{ name: "mettles_session", value: "A".repeat(43), url: unavailable }]);
    const failed = await context.newPage();
    try {
      await failed.goto(unavailable + "/app/sites");
      await expect(failed.getByRole("heading", { name: "We couldn't load this", exact: true })).toBeVisible();
      await expect(failed.getByRole("button", { name: "Try again", exact: true })).toBeVisible();
      expect((await new AxeBuilder({ page: failed }).analyze()).violations).toEqual([]);
      await capture(failed, info, "UnavailablePage");
    } finally {
      await failed.close();
    }
  } finally {
    await context.close();
  }
});

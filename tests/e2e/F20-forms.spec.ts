import { randomUUID } from "node:crypto";
import { readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type APIRequestContext, type Page, type TestInfo } from "@playwright/test";
import postgres from "postgres";
import { payForSites, reviewSites, sitesAccount, sitesOrigin } from "../setup/sites-browser";

const domain = "alpha.example";
const site = `${sitesOrigin}/app/sites/${domain}`;
const fixtureOrigin = "http://127.0.0.1:4413";
const fixtureHeaders = { "x-checker-token": "test-checker-token-at-least-32-characters" };
const urgent = `Urgent: ${domain} form leads aren’t arriving`;

async function control(request: APIRequestContext, path: string, data?: string) {
  expect((await request.post(fixtureOrigin + path, { headers: fixtureHeaders, data })).status()).toBe(204);
}

async function fixtureLog(request: APIRequestContext) {
  const response = await request.get(fixtureOrigin + "/forms-fixture/requests", { headers: fixtureHeaders });
  expect(response.status()).toBe(200);
  const data = await response.json() as { calls: { path: string; method: string }[]; leads: { valid: boolean }[] };
  return { requests: data.calls.map(call => `${call.method} ${call.path.split("?")[0]}`), leads: data.leads };
}

async function tick(request: APIRequestContext) {
  const headers = { "x-tasks-token": "test-tasks-token-at-least-32-characters-ok" };
  expect((await request.post("http://localhost:4411/tick", { headers })).status()).toBe(200);
}

async function emailWith(address: string, subject: string) {
  const directory = process.env.METTLES_E2E_MAIL!;
  const emails = await Promise.all((await readdir(directory)).filter(file => file.endsWith(".json"))
    .map(async file => JSON.parse(await readFile(join(directory, file), "utf8")) as { to: string; subject: string; text: string; html: string }));
  return emails.filter(mail => mail.to === address && mail.subject === subject);
}

async function capture(page: Page, info: TestInfo, name: string) {
  if (process.env.METTLES_F20_CAPTURE !== "1") return;
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: info.outputPath(`${name}-${info.project.name}.png`), fullPage: true, scale: "css" });
}

test("routes a saved form through proof, recognizes real fixture arrivals and recovers after missed leads", async ({ page, request, browser }, info) => {
  test.setTimeout(90_000);
  await sitesAccount(page, info.project.name === "phone" ? "192.0.2.195" : "192.0.2.196");
  await payForSites(page, "Solo");
  const recipient = `f20-${randomUUID().slice(0, 9)}@alerts.example`;
  await page.goto(sitesOrigin + "/app/settings/alerts");
  await page.getByLabel("Email address", { exact: true }).fill(recipient);
  await page.getByRole("button", { name: "Add email address" }).click();
  await expect.poll(async () => (await emailWith(recipient, "Confirm your Mettles alerts")).length).toBe(1);
  const [invite] = await emailWith(recipient, "Confirm your Mettles alerts");
  await page.goto(invite!.text.split("\n").find(line => line.startsWith("Confirm alerts: "))!.slice("Confirm alerts: ".length));
  await page.getByRole("button", { name: "Confirm alerts", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Email alerts confirmed");
  await page.goto(sitesOrigin + "/app/sites/add");
  await reviewSites(page, domain);
  await page.getByRole("button", { name: "Watch 1 site" }).click();
  await expect(page).toHaveURL(sitesOrigin + "/app/sites");

  const sql = postgres(process.env.TEST_DATABASE_URL!, { max: 1 });
  try {
    await control(request, "/proof/reset");
    await control(request, "/forms-fixture/reset");
    const baseline = (await fixtureLog(request)).requests.length;
    await page.goto(site);
    await page.getByRole("link", { name: "Test a form", exact: true }).click();
    await page.getByLabel("Page address", { exact: true }).fill(`https://${domain}/forms/basic`);
    await page.getByRole("button", { name: "Read page", exact: true }).click();
    await expect(page.getByText("Found one form.")).toBeVisible();
    await expect(page.getByRole("table", { name: "Test answers" })).toContainText("This is an automatic Mettles test. Please ignore it.");
    await page.getByRole("button", { name: "Save this form", exact: true }).click();
    await expect(page).toHaveURL(/\/forms\/[a-f0-9-]{36}$/u);
    const formUrl = page.url();
    const id = formUrl.split("/").at(-1)!;
    await expect(page.getByRole("heading", { name: /One step first/u })).toBeVisible();
    await expect(page.getByRole("button", { name: "Send the first test" })).toHaveCount(0);
    await capture(page, info, "AddFormProve");
    const unproved = (await fixtureLog(request)).requests.slice(baseline);
    expect(unproved).toEqual(["GET /forms/basic", "GET /forms/basic"]);
    await tick(request);
    expect((await fixtureLog(request)).requests.slice(baseline)).toEqual(unproved);

    await page.getByRole("button", { name: "Prove you control this site", exact: true }).click();
    await expect(page).toHaveURL(`${site}/prove?form=${id}`);
    const token = page.locator(".proof-file code").nth(1);
    await expect(token).toHaveText(/^[a-f0-9]{40}$/u);
    await control(request, "/proof/dns", await token.innerText());
    await page.getByRole("button", { name: "Check now", exact: true }).click();
    await expect(page).toHaveURL(formUrl);
    await expect(page.getByText("You’ve proved you control this site.", { exact: false })).toBeVisible();
    await expect(page.locator(".form-code")).toHaveText(/^test-[a-f0-9]{20}@in\.mettles\.example$/u);
    await page.getByLabel(/^Time each day/u).fill("09:15");
    await page.getByLabel(/^Time each day/u).blur();
    expect(await page.evaluate(() => document.documentElement.scrollWidth === document.documentElement.clientWidth)).toBe(true);
    await capture(page, info, "AddForm");
    await page.getByRole("button", { name: "Send the first test", exact: true }).click();
    await expect(page).toHaveURL(formUrl + "?message=waiting");
    const [configured] = await sql`select schedule from forms where id = ${id}`;
    expect(configured?.schedule).toBe("09:15");
    await expect.poll(async () => {
      await page.reload();
      return page.getByRole("cell", { name: "Arrived", exact: true }).count();
    }).toBe(1);
    const arrivedLog = await fixtureLog(request);
    expect(arrivedLog.requests.slice(baseline).filter(call => call.startsWith("POST"))).toEqual(["POST /forms/submit"]);
    expect(arrivedLog.leads).toMatchObject([{ valid: true }]);

    await control(request, "/forms-fixture/miss");
    await sql`update forms set next_at = now() where id = ${id}`;
    await tick(request);
    const expire = (attempt: number) => sql`update form_tests set
      sent_at = now() - interval '16 minutes', deadline = now() - interval '6 minutes'
      where form_id = ${id} and attempt = ${attempt} and status = 'waiting'`;
    expect((await expire(1)).count).toBe(1);
    await tick(request);
    expect(await emailWith(recipient, urgent)).toEqual([]);
    expect((await expire(2)).count).toBe(1);
    await tick(request);
    await expect.poll(async () => (await emailWith(recipient, urgent)).length).toBe(1);
    const [mail] = await emailWith(recipient, urgent);
    expect(mail?.text).toContain(`Open this form: http://localhost:4410/app/sites/${domain}/forms/${id}`);
    const emailPage = await browser.newPage({ viewport: { width: info.project.name === "phone" ? 390 : 680, height: 844 } });
    try {
      await emailPage.setContent(mail!.html);
      await expect(emailPage.getByRole("heading", { name: "Contact form leads aren’t arriving" })).toBeVisible();
      await capture(emailPage, info, "EmailForm");
    } finally {
      await emailPage.close();
    }

    await page.goto(sitesOrigin + "/app");
    await expect(page.getByRole("link", { name: /Contact form leads aren’t arriving/u })).toBeVisible();
    await page.goto(site);
    await expect(page.getByRole("heading", { name: "Contact form leads aren’t arriving" })).toBeVisible();
    await expect(page.getByText("Contact form stopped delivering", { exact: true })).toBeVisible();
    await expect(page.getByText(/^Last good test /u)).toBeVisible();
    await capture(page, info, "SiteCedar");
    await page.getByRole("link", { name: "Open this form", exact: true }).click();
    await expect(page).toHaveURL(formUrl);
    await expect(page.getByRole("cell", { name: "Never arrived", exact: true })).toHaveCount(2);
    await capture(page, info, "FormDetail");
    await control(request, "/forms-fixture/deliver");
    await sql`update forms set last_manual_at = now() - interval '61 seconds' where id = ${id}`;
    await page.getByRole("button", { name: "I fixed it, send a test", exact: true }).click();
    await expect(page).toHaveURL(formUrl + "?message=waiting");
    await expect.poll(async () => {
      await page.reload();
      return page.getByRole("cell", { name: "Arrived", exact: true }).count();
    }).toBe(2);
    await expect(page.getByRole("heading", { name: "Leads aren’t arriving", exact: true })).toHaveCount(0);
    await tick(request);
    expect(await emailWith(recipient, `Fixed: ${domain} form leads are arriving`)).toHaveLength(1);

    await control(request, "/forms-fixture/down");
    await sql`update forms set next_at = now() where id = ${id}`;
    await tick(request);
    await page.reload();
    await expect(page.getByRole("cell", { name: "Couldn’t test", exact: true })).toBeVisible();
    await expect(page.getByRole("cell", { name: "We couldn’t load the form page.", exact: true })).toBeVisible();
    expect(await emailWith(recipient, urgent)).toHaveLength(1);
    await capture(page, info, "States2");

    await page.getByRole("link", { name: "Edit test", exact: true }).click();
    await capture(page, info, "EditForm");
    await page.getByLabel("Name", { exact: true }).fill("Sales form");
    await page.getByLabel("Time each day", { exact: true }).fill("10:30");
    await page.getByRole("button", { name: "Save form", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Sales form", exact: true })).toBeVisible();
    await page.getByRole("link", { name: "Edit test", exact: true }).click();
    await page.getByRole("button", { name: "Pause daily tests", exact: true }).click();
    await expect(page.getByRole("status")).toHaveText("Daily tests paused.");
    await page.getByRole("link", { name: "Edit test", exact: true }).click();
    await page.getByRole("button", { name: "Resume daily tests", exact: true }).click();
    await expect(page.getByRole("status")).toHaveText("Daily tests resumed.");

    await control(request, "/proof/reset");
    await control(request, "/forms-fixture/deliver");
    await sql`update site_proofs set first_miss_at = now() - interval '7 days', next_at = now()
      from forms where forms.id = ${id} and site_proofs.site_id = forms.site_id and site_proofs.workspace_id = forms.workspace_id`;
    await sql`update forms set next_at = now() where id = ${id}`;
    const beforeLoss = await fixtureLog(request);
    await tick(request);
    await page.reload();
    await expect(page.getByRole("heading", { name: "Form tests are paused until proof returns", exact: true })).toBeVisible();
    const afterLoss = await fixtureLog(request);
    expect(afterLoss.requests).toEqual(beforeLoss.requests);
    expect(afterLoss.leads).toHaveLength(4);

    await page.getByRole("link", { name: "Edit test", exact: true }).click();
    await page.getByText("Stop testing this form", { exact: true }).click();
    await page.getByRole("button", { name: "Stop testing", exact: true }).click();
    await expect(page).toHaveURL(site + "?message=form-removed");
    expect((await page.request.get(formUrl)).status()).toBe(404);
    const log = JSON.stringify({
      beforeProof: unproved, proved: beforeLoss.requests.slice(baseline), afterLoss: afterLoss.requests.slice(beforeLoss.requests.length),
    }, null, 2);
    if (process.env.METTLES_F20_CAPTURE === "1") await writeFile(info.outputPath(`requests-${info.project.name}.json`), log + "\n");
    await info.attach("form-request-log", { contentType: "application/json", body: log });
  } finally {
    await control(request, "/proof/reset");
    await control(request, "/forms-fixture/reset");
    await sql.end();
  }
});

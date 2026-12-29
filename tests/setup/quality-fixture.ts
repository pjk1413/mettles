import { randomBytes, randomUUID } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { expect, type APIRequestContext, type Page } from "@playwright/test";
import postgres from "postgres";
import { payForSites, reviewSites, sitesAccount, sitesOrigin } from "./sites-browser";

const fixtureHeaders = { "x-checker-token": "test-checker-token-at-least-32-characters" };
export const longDomain = "m".repeat(52) + ".example";
export const longJob = "A".repeat(100);
const account = sitesOrigin + "/app/settings/account";

export async function fixtureControl(request: APIRequestContext, path: string, data?: string) {
  expect((await request.post("http://127.0.0.1:4413" + path, { headers: fixtureHeaders, data })).status()).toBe(204);
}

export async function qualityTick(request: APIRequestContext) {
  expect((await request.post("http://localhost:4411/tick", {
    headers: { "x-tasks-token": "test-tasks-token-at-least-32-characters-ok" },
  })).status()).toBe(200);
}

export async function qualityMail(to: string, subject: string) {
  const directory = process.env.METTLES_E2E_MAIL!;
  let result: { text: string } | undefined;
  await expect.poll(async () => {
    for (const file of (await readdir(directory)).filter(name => name.endsWith(".json"))) {
      const item = JSON.parse(await readFile(join(directory, file), "utf8"));
      if (item.to === to && item.subject === subject) result = item;
    }
    return Boolean(result);
  }).toBe(true);
  return result!.text.match(/https?:\/\/[^\s]+/u)![0]!;
}

async function seedLongSite(email: string, formId: string) {
  const sql = postgres(process.env.TEST_DATABASE_URL!, { max: 1 });
  try {
    const [site] = await sql`select sites.id, sites.workspace_id from sites
      join workspaces on workspaces.id = sites.workspace_id join users on users.id = workspaces.owner_id
      where sites.domain = ${longDomain} and users.email = ${email}`;
    await sql`insert into site_proofs (workspace_id,site_id,token,status,method,started_at,proved_at)
      values (${site!.workspace_id},${site!.id},${randomBytes(20).toString("hex")},'proved','dns',now(),now())`;
    const [link] = await sql`insert into link_pages (workspace_id,site_id,url,url_digest,page_title,last_checked_at)
      values (${site!.workspace_id},${site!.id},${`https://${longDomain}/hub`},${randomUUID()},'Visitor links',now()) returning id`;
    const [form] = await sql`insert into forms
      (workspace_id,site_id,name,url,form_index,fingerprint,address,schedule,schedule_zone,created_at,enabled_at,last_arrived_at)
      select workspace_id,${site!.id},name,${`https://${longDomain}/forms/basic`},form_index,fingerprint,
        ${`test-${randomBytes(10).toString("hex")}@in.mettles.example`},schedule,schedule_zone,now(),enabled_at,last_arrived_at
      from forms where id = ${formId} and workspace_id = ${site!.workspace_id} returning id`;
    expect(link?.id).toBeTruthy();
    expect(form?.id).toBeTruthy();
    return { site: `${sitesOrigin}/app/sites/${longDomain}`, linkId: link!.id as string, formId: form!.id as string };
  } finally {
    await sql.end();
  }
}

export async function seedQuality(page: Page, visitor: string) {
  const email = await sitesAccount(page, visitor);
  const checkout = await payForSites(page, "Agency");
  const url = (path: string) => sitesOrigin + path;
  await page.goto(url("/app/sites/add"));
  await reviewSites(page, `alpha.example\nbeta.example\n${longDomain}`);
  await page.getByRole("button", { name: "Watch 3 sites", exact: true }).click();
  await expect(page).toHaveURL(url("/app/sites"));
  const site = url("/app/sites/alpha.example");

  await fixtureControl(page.request, "/links-watch/normal");
  await fixtureControl(page.request, "/dmarc/present");
  await fixtureControl(page.request, "/mx/normal");
  await page.goto(site + "/links/add");
  await page.getByLabel("Page address").fill("/hub");
  await page.getByLabel("Links to skip (optional)").fill("/skipped");
  await page.getByRole("button", { name: "Start checking", exact: true }).click();
  await expect(page).toHaveURL(/\/links\/add\?page=[0-9a-f-]+$/u);
  const links = site + "/links" + new URL(page.url()).search;
  await page.goto(url("/app/jobs/add"));
  await page.getByLabel("Name", { exact: true }).fill(longJob);
  await page.getByRole("button", { name: "Save job", exact: true }).click();
  await page.getByRole("link", { name: "Open this job", exact: true }).click();
  await expect(page).toHaveURL(/\/app\/jobs\/[0-9a-f-]+$/u);
  const job = page.url();
  await page.goto(url("/app/jobs/add"));
  await page.getByLabel("Name", { exact: true }).fill("Nightly backup");
  await page.getByRole("button", { name: "Save job", exact: true }).click();
  await page.getByRole("link", { name: "Open this job", exact: true }).click();
  await expect(page).toHaveURL(/\/app\/jobs\/[0-9a-f-]+$/u);
  const shortJob = page.url();

  await fixtureControl(page.request, "/proof/reset");
  await page.goto(site + "/forms/add");
  await page.getByLabel("Page address", { exact: true }).fill("https://alpha.example/forms/basic");
  await page.getByRole("button", { name: "Read page", exact: true }).click();
  await page.getByRole("button", { name: "Save this form", exact: true }).click();
  await expect(page).toHaveURL(/\/forms\/[a-f0-9-]{36}$/u);
  const form = page.url();
  await page.getByRole("button", { name: "Prove you control this site", exact: true }).click();
  const token = page.locator(".proof-file code").nth(1);
  await expect(token).toHaveText(/^[a-f0-9]{40}$/u);
  await fixtureControl(page.request, "/proof/dns", await token.innerText());
  await page.getByRole("button", { name: "Check now", exact: true }).click();
  await expect(page).toHaveURL(form);
  await page.getByRole("button", { name: "Send the first test", exact: true }).click();
  await expect(page).toHaveURL(form + "?message=waiting");
  await expect.poll(async () => {
    await page.reload();
    return page.getByRole("cell", { name: "Arrived", exact: true }).count();
  }).toBe(1);
  const long = await seedLongSite(email, form.split("/").at(-1)!);

  await page.goto(site);
  await page.getByRole("link", { name: "Create client report", exact: true }).click();
  await page.getByRole("button", { name: "Create link", exact: true }).click();
  const report = page.getByRole("link", { name: "View report for alpha.example", exact: true });
  await expect(report).toBeVisible();
  const reportPath = (await report.getAttribute("href"))!;

  const recipient = `quality-${randomUUID().slice(0, 9)}@example.test`;
  await page.goto(url("/app/settings/alerts"));
  await page.getByLabel("Email address", { exact: true }).fill(recipient);
  await page.getByRole("button", { name: "Add email address", exact: true }).click();
  const alert = await qualityMail(recipient, "Confirm your Mettles alerts");
  const changed = `change-${randomUUID().slice(0, 9)}@example.test`;
  await page.goto(account);
  await page.getByLabel("Email", { exact: true }).fill(changed);
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  const confirm = await qualityMail(changed, "Confirm your new Mettles email");

  await page.goto(url("/forgot"));
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByRole("button", { name: "Send reset link", exact: true }).click();
  await expect(page).toHaveURL(url("/forgot/sent"));
  const reset = await qualityMail(email, "Choose a new password");

  const unconfirmed = `verify-${randomUUID().slice(0, 9)}@example.test`;
  await page.goto(url("/signup"));
  await page.getByLabel("Work email", { exact: true }).fill(unconfirmed);
  await page.getByLabel("Password", { exact: true }).fill("quality fixture password");
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await expect(page).toHaveURL(url("/signup/sent"));
  const verify = await qualityMail(unconfirmed, "Confirm your email");

  const created = await page.request.post(url("/api/checks"), { data: { domain: "alpha.example" } });
  expect(created.status()).toBe(201);
  const result = new URL((await created.json()).href, url("/")).href;
  await qualityTick(page.request);
  await page.goto(result);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/things? to fix|Nothing needs you/u);
  return { checkout, site, links, form, job, shortJob, long, report: url(reportPath), alert, confirm, verify, reset, result };
}

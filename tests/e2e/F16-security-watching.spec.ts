import { randomUUID } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type APIRequestContext, type Page, type TestInfo } from "@playwright/test";
import postgres from "postgres";
import { payForSites, reviewSites, sitesAccount, sitesOrigin } from "../setup/sites-browser";

const site = sitesOrigin + "/app/sites/alpha.example";
const settings = sitesOrigin + "/app/settings/alerts";
const securityLabel = "Security header changes";
const subject = "Fix this week: alpha.example";
type FakeEmail = { to: string; subject: string; text: string };

async function messages(address: string) {
  const directory = process.env.METTLES_E2E_MAIL!;
  const files = (await readdir(directory)).filter(file => file.endsWith(".json"));
  const mail = await Promise.all(files.map(async file => JSON.parse(await readFile(join(directory, file), "utf8")) as FakeEmail));
  return mail.filter(email => email.to === address);
}

async function fixture(request: APIRequestContext, state: "normal" | "weakened" | "default") {
  const response = await request.post(`http://127.0.0.1:4413/security/${state}`, {
    headers: { "x-checker-token": "test-checker-token-at-least-32-characters" },
  });
  expect(response.status()).toBe(204);
}

async function tick(request: APIRequestContext) {
  const response = await request.post("http://localhost:4411/tick", {
    headers: { "x-tasks-token": "test-tasks-token-at-least-32-characters-ok" },
  });
  expect(response.status()).toBe(200);
}

async function capture(page: Page, info: TestInfo, screen: string) {
  if (process.env.METTLES_F16_CAPTURE !== "1") return;
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: info.outputPath(`${screen}-${info.project.name}.png`), fullPage: true, scale: "css" });
}

test("shows six headers, updates on demand, groups confirmed losses and emails once after opt-in", async ({ page, request }, info) => {
  test.setTimeout(60_000);
  const email = await sitesAccount(page, info.project.name === "phone" ? "192.0.2.161" : "192.0.2.162");
  await payForSites(page, "Solo");
  const address = `headers-${randomUUID().slice(0, 9)}@alerts.example`;
  await page.goto(settings);
  await expect(page.getByRole("checkbox", { name: securityLabel })).not.toBeChecked();
  await page.getByLabel("Email address", { exact: true }).fill(address);
  await page.getByRole("button", { name: "Add email address" }).click();
  await expect(page.getByRole("status")).toHaveText("Confirmation email queued. Alerts start once the address is confirmed.");
  let link: string | undefined;
  await expect.poll(async () => {
    const invite = (await messages(address)).find(item => item.subject === "Confirm your Mettles alerts");
    link = invite?.text.split("\n").find(line => line.startsWith("Confirm alerts: "))?.slice("Confirm alerts: ".length);
    return Boolean(link);
  }).toBe(true);
  await page.goto(link!);
  await page.getByRole("button", { name: "Confirm alerts", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Email alerts confirmed");

  const sql = postgres(process.env.TEST_DATABASE_URL!, { max: 1 });
  try {
    await fixture(request, "normal");
    await page.goto(sitesOrigin + "/app/sites/add");
    await reviewSites(page, "alpha.example");
    await page.getByRole("button", { name: "Watch 1 site" }).click();
    await expect(page).toHaveURL(sitesOrigin + "/app/sites");
    await tick(request);
    await page.goto(site);
    await expect(page.getByText("5 of 6 in place", { exact: true })).toBeVisible();
    await capture(page, info, "SiteNorth");
    await page.getByRole("link", { name: "See details for security headers" }).click();
    await expect(page).toHaveURL(site + "/security");
    await expect(page.getByRole("heading", { name: "Security headers", exact: true })).toBeVisible();
    const table = page.getByRole("table", { name: "Security headers" });
    await expect(table.getByRole("row")).toHaveCount(7);
    await expect(table.getByRole("row").filter({ hasText: "X-Content-Type-Options" })).toContainText("Stops browsers guessing file types");
    await expect(table.getByRole("row").filter({ hasText: "Permissions-Policy" })).toContainText("Not set");
    await expect(table.getByRole("cell").filter({ hasText: /\bIn place$/u })).toHaveCount(5);
    await expect(page.getByRole("link", { name: "See what changed" })).toHaveCount(0);
    await page.getByRole("link", { name: "alpha.example", exact: true }).focus();
    await page.keyboard.press("Tab");
    const check = page.getByRole("button", { name: "Check now", exact: true });
    await expect(check).toBeFocused();
    await expect(check).toHaveCSS("outline-style", "solid");
    await check.blur();
    await capture(page, info, "Security");

    await fixture(request, "weakened");
    await page.getByRole("button", { name: "Check now", exact: true }).click();
    await expect(page.getByRole("status")).toHaveText("Security headers checked.");
    await expect(table.getByRole("row").filter({ hasText: "X-Content-Type-Options" })).toContainText("Not set");
    await expect(table.getByRole("row").filter({ hasText: "Strict-Transport-Security" })).toContainText("Could be stronger");
    await expect(page.getByRole("link", { name: "See what changed" })).toHaveCount(0);

    const [monitor] = await sql`select monitors.id from monitors join workspaces on workspaces.id = monitors.workspace_id
      join users on users.id = workspaces.owner_id join sites on sites.id = monitors.site_id
      where users.email = ${email} and sites.domain = 'alpha.example' and monitors.kind = 'security'`;
    expect(monitor).toBeDefined();
    const candidate = await sql`update baselines set candidate_at = now() - interval '4 minutes'
      where monitor_id = ${monitor!.id} and signal = 'security' and candidate_at is not null returning signal`;
    expect(candidate).toHaveLength(1);
    await sql`update monitors set next_at = now() where id = ${monitor!.id}`;
    await tick(request);
    await page.reload();
    await expect(page.getByRole("link", { name: "See what changed" })).toBeVisible();
    await page.getByRole("link", { name: "See what changed" }).click();
    const issue = page.locator("article.watch-fix").filter({ has: page.getByRole("heading", { name: "3 security headers were removed or weakened" }) });
    await expect(issue).toHaveCount(1);
    await expect(issue).toContainText("strict-transport-security: max-age=31536000");
    await expect(issue).toContainText("strict-transport-security: max-age=7776000");
    await expect(issue).toContainText("x-content-type-options: Not set");
    await expect(issue).toContainText("frame-protection: frame-ancestors *");
    await expect(issue).not.toContainText("permissions-policy");
    expect((await messages(address)).map(mail => mail.subject)).toEqual(["Confirm your Mettles alerts"]);
    await capture(page, info, "SiteNorth-change");

    await page.goto(settings);
    await expect(page.getByRole("checkbox", { name: securityLabel })).not.toBeChecked();
    await page.getByRole("checkbox", { name: securityLabel }).check();
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByRole("status")).toHaveText("Alert settings saved.");
    await tick(request);
    await expect.poll(async () => (await messages(address)).filter(mail => mail.subject === subject).length).toBe(1);
    await tick(request);
    const alerts = (await messages(address)).filter(mail => mail.subject === subject);
    expect(alerts).toHaveLength(1);
    expect(alerts[0]!.text).toContain("Before: strict-transport-security: max-age=31536000");
    expect(alerts[0]!.text).toContain("Now: strict-transport-security: max-age=7776000");
    expect(alerts[0]!.text).not.toContain("permissions-policy");
  } finally {
    await sql.end();
    await fixture(request, "default");
  }
});

import { randomBytes, randomUUID } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type Page, type TestInfo } from "@playwright/test";
import postgres from "postgres";
import { payForSites, reviewSites, sitesAccount, sitesOrigin } from "../setup/sites-browser";

const account = sitesOrigin + "/app/settings/account";
const site = sitesOrigin + "/app/sites/alpha.example";
const exportUrl = sitesOrigin + "/api/account/export";
const initialPassword = "fixture sites password";
const newPassword = "fixture changed password";

async function fakeEmail(to: string, subject: string) {
  const directory = process.env.METTLES_E2E_MAIL!;
  let result: { text: string } | undefined;
  await expect.poll(async () => {
    for (const file of (await readdir(directory)).filter(name => name.endsWith(".json"))) {
      const message = JSON.parse(await readFile(join(directory, file), "utf8"));
      if (message.to === to && message.subject === subject) result = message;
    }
    return Boolean(result);
  }).toBe(true);
  return result!;
}

function actionLink(message: { text: string }, label: string) {
  const prefix = label + ": ";
  const link = message.text.split("\n").find(line => line.startsWith(prefix))?.slice(prefix.length);
  if (!link) throw new Error("The fixture email is missing its action link.");
  return link;
}

async function login(page: Page, email: string, password: string) {
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(sitesOrigin + "/app");
}

async function capture(page: Page, info: TestInfo, name: string) {
  if (process.env.METTLES_F22_CAPTURE !== "1") return;
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: info.outputPath(`${name}-${info.project.name}.png`), fullPage: true, scale: "css" });
}

test("confirms a new email, rotates sessions, downloads private data safely and leaves cleanly", async ({ page, browser, request }, info) => {
  test.setTimeout(100_000);
  const visitor = info.project.name === "phone" ? "192.0.2.215" : "192.0.2.216";
  const oldEmail = await sitesAccount(page, visitor);
  const email = `moved-${randomUUID().slice(0, 10)}@agency.example`;
  const recipient = `f22-${randomUUID().slice(0, 9)}@alerts.example`;
  await payForSites(page, "Agency");
  await page.goto(sitesOrigin + "/app/sites/add");
  await reviewSites(page, "alpha.example");
  await page.getByRole("button", { name: "Watch 1 site", exact: true }).click();
  await expect(page).toHaveURL(sitesOrigin + "/app/sites");
  await page.goto(site);
  await page.getByRole("link", { name: "Add a job", exact: true }).click();
  await page.getByLabel("Name", { exact: true }).fill("Exit fixture backup");
  await page.getByRole("button", { name: "Save job", exact: true }).click();
  const command = page.locator(".job-command code");
  await expect(command).toHaveText(/curl -fsS http:\/\/localhost:4418\/ping\/[A-Za-z0-9_-]{43}$/u);
  const ping = (await command.innerText()).slice("curl -fsS ".length);
  expect((await request.get(ping)).status()).toBe(200);

  await page.goto(site);
  await page.getByRole("link", { name: "Create client report", exact: true }).click();
  await page.getByRole("button", { name: "Create link", exact: true }).click();
  const reportLink = page.getByRole("link", { name: "View report for alpha.example", exact: true });
  await expect(reportLink).toBeVisible();
  const report = new URL((await reportLink.getAttribute("href"))!, sitesOrigin).href;
  expect((await request.get(report)).status()).toBe(200);
  await page.goto(sitesOrigin + "/app/settings/alerts");
  await page.getByLabel("Email address", { exact: true }).fill(recipient);
  await page.getByRole("button", { name: "Add email address" }).click();
  const alert = actionLink(await fakeEmail(recipient, "Confirm your Mettles alerts"), "Confirm alerts");
  expect((await request.get(alert)).status()).toBe(200);
  await page.goto(sitesOrigin + "/app/settings/connect");
  const webhook = "https://beta.example/receive-mettles";
  await page.getByLabel("Address", { exact: true }).fill(webhook);
  await page.getByRole("button", { name: "Save webhook", exact: true }).click();
  const webhookKey = page.getByTestId("webhook-secret");
  await expect(webhookKey).toHaveText(/^[A-Za-z0-9_-]{43}$/u);
  const signingKey = await webhookKey.innerText();

  const sql = postgres(process.env.TEST_DATABASE_URL!, { max: 1 });
  const previous = await browser.newContext();
  try {
    const [owner] = await sql`select users.id as user_id, workspaces.id as workspace_id, subscriptions.provider_id
      from users join workspaces on workspaces.owner_id = users.id join subscriptions on subscriptions.workspace_id = workspaces.id
      where users.email = ${oldEmail}`;
    await sql`insert into site_proofs (workspace_id,site_id,token,status,method,started_at,proved_at)
      select workspace_id,id,${randomBytes(20).toString("hex")},'proved','dns',now(),now()
      from sites where workspace_id = ${owner!.workspace_id} and domain = 'alpha.example'`;
    await page.goto(account);
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.getByLabel("Name for reports", { exact: true }).fill("Cedar Workshop");
    await page.getByLabel("Time zone", { exact: true }).selectOption("America/Chicago");
    await page.getByRole("button", { name: "Save changes", exact: true }).click();
    await expect(page.getByRole("status")).toContainText("Check the new address");
    await expect(page.getByLabel("Email", { exact: true })).toHaveValue(oldEmail);
    const emailLink = actionLink(await fakeEmail(email, "Confirm your new Mettles email"), "Confirm new email");
    const opened = await page.goto(emailLink);
    expect(opened?.headers()["referrer-policy"]).toBe("no-referrer");
    expect(opened?.headers()["x-robots-tag"]).toBe("noindex, nofollow");
    const [before] = await sql`select email from users where id = ${owner!.user_id}`;
    expect(before?.email).toBe(oldEmail);
    await page.getByRole("button", { name: "Confirm new email", exact: true }).click();
    await expect(page.getByRole("status")).toHaveText("Email changed. Sign in with the new address.");
    await fakeEmail(oldEmail, "Your Mettles sign-in email changed");
    await login(page, email, initialPassword);
    await page.goto(account);
    await expect(page.getByLabel("Time zone", { exact: true })).toHaveValue("America/Chicago");
    await expect(page.getByLabel("Name for reports", { exact: true })).toHaveValue("Cedar Workshop");
    await expect(page.getByLabel("Email", { exact: true })).toHaveValue(email);
    await expect(page.getByText("Forms can be tested here", { exact: true })).toBeVisible();
    await capture(page, info, "Account");
    await previous.addCookies(await page.context().cookies(sitesOrigin));

    await page.getByText("Change password", { exact: true }).click();
    await page.getByLabel("Current password", { exact: true }).fill(initialPassword);
    await page.getByLabel("New password", { exact: true }).fill(newPassword);
    await page.getByLabel("Repeat new password", { exact: true }).fill(newPassword);
    await page.getByRole("button", { name: "Save password", exact: true }).click();
    await expect(page.getByRole("status")).toHaveText("Password changed.");
    expect((await previous.request.get(exportUrl)).status()).toBe(401);

    await page.getByRole("button", { name: "Sign out", exact: true }).click();
    await expect(page).toHaveURL(sitesOrigin + "/signin");
    await login(page, email, newPassword);
    await page.goto(account);
    const downloadEvent = page.waitForEvent("download");
    await page.getByRole("link", { name: "Download my data", exact: true }).click();
    const download = await downloadEvent;
    expect(download.suggestedFilename()).toBe("mettles-data.json");
    const content = await readFile((await download.path())!, "utf8");
    expect(JSON.parse(content)).toMatchObject({
      tables: {
        users: [{ email }], workspaces: [{ name: "Cedar Workshop", timeZone: "America/Chicago" }],
        sites: [{ domain: "alpha.example" }], jobs: [{ name: "Exit fixture backup" }],
      },
    });
    for (const withheld of [newPassword, ping.split("/").at(-1)!, report.split("/").at(-1)!, alert.split("/").at(-1)!,
      signingKey, webhook, "providerToken", "passwordDigest", "keyHash", "sealedKey"]) expect(content).not.toContain(withheld);

    await page.locator(".account-delete summary").click();
    await expect(page.getByRole("heading", { name: "Delete your account?", exact: true })).toBeVisible();
    await capture(page, info, "States2");
    await page.getByRole("button", { name: "Keep my account", exact: true }).click();
    expect((await page.request.get(exportUrl)).status()).toBe(200);
    await page.locator(".account-delete summary").click();
    const typed = page.getByLabel("Type your email", { exact: true });
    await typed.fill("wrong@example.test");
    await page.getByRole("button", { name: "Delete account now", exact: true }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Enter the email address on your account" })).toBeVisible();
    await sql`update subscriptions set provider_id = 'fixture-cancellation-error' where workspace_id = ${owner!.workspace_id}`;
    await typed.fill(email);
    await page.getByRole("button", { name: "Delete account now", exact: true }).click();
    await expect(page.getByRole("alert").filter({ hasText: "We couldn’t cancel your plan" })).toBeVisible();
    expect((await page.request.get(exportUrl)).status()).toBe(200);
    await sql`update subscriptions set provider_id = ${owner!.provider_id} where workspace_id = ${owner!.workspace_id}`;
    await typed.fill(email);
    await page.getByRole("button", { name: "Delete account now", exact: true }).click();
    await expect(page.getByRole("status")).toHaveText("Account deleted.");
    expect((await page.request.get(exportUrl)).status()).toBe(401);
    for (const href of [ping, alert, report]) expect((await request.get(href)).status()).toBe(404);
    expect(await sql`select id from users where id = ${owner!.user_id}`).toHaveLength(0);
    expect(await sql`select id from monitors where workspace_id = ${owner!.workspace_id}`).toHaveLength(0);
    expect(await sql`select version from webhook_connections where workspace_id = ${owner!.workspace_id}`).toHaveLength(0);
    await sitesAccount(page, visitor, email);
    const [recreated] = await sql`select id from users where email = ${email}`;
    expect(recreated?.id).toBeTruthy();
    expect(recreated?.id).not.toBe(owner!.user_id);
    await page.goto(account);
    await expect(page.getByLabel("Name for reports", { exact: true })).toHaveValue("Your workspace");
  } finally {
    await previous.close();
    await sql.end();
  }
});

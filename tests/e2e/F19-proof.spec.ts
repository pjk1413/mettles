import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type APIRequestContext, type Page, type TestInfo } from "@playwright/test";
import postgres from "postgres";
import { payForSites, reviewSites, sitesAccount, sitesOrigin } from "../setup/sites-browser";

const domain = "alpha.example";
const site = `${sitesOrigin}/app/sites/${domain}`;
const prove = `${site}/prove`;
const account = sitesOrigin + "/app/settings/account";
const path = `https://${domain}/.well-known/mettles.txt`;

async function fixture(request: APIRequestContext, method: "dns" | "file" | "reset", token?: string) {
  const response = await request.post(`http://127.0.0.1:4413/proof/${method}`, {
    headers: { "x-checker-token": "test-checker-token-at-least-32-characters" }, data: token,
  });
  expect(response.status()).toBe(204);
}

async function tick(request: APIRequestContext) {
  const response = await request.post("http://localhost:4411/tick", {
    headers: { "x-tasks-token": "test-tasks-token-at-least-32-characters-ok" },
  });
  expect(response.status()).toBe(200);
}

async function emailWith(address: string, subject: string) {
  const directory = process.env.METTLES_E2E_MAIL!;
  let found: { to: string; subject: string; text: string } | undefined;
  await expect.poll(async () => {
    for (const file of (await readdir(directory)).filter(name => name.endsWith(".json"))) {
      const mail = JSON.parse(await readFile(join(directory, file), "utf8"));
      if (mail.to === address && mail.subject === subject) found = mail;
    }
    return Boolean(found);
  }).toBe(true);
  return found!;
}

async function openProof(page: Page) {
  await payForSites(page, "Solo");
  await page.goto(sitesOrigin + "/app/sites/add");
  await reviewSites(page, domain);
  await page.getByRole("button", { name: "Watch 1 site" }).click();
  await expect(page).toHaveURL(sitesOrigin + "/app/sites");
  await page.goto(prove);
  await expect(page.getByRole("button", { name: "Get proof value" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Add this DNS record" })).toHaveCount(0);
  await page.goto(site);
  await page.getByText("Settings for this site", { exact: true }).click();
  await page.getByRole("button", { name: "Prove you control this site", exact: true }).click();
  await expect(page).toHaveURL(prove);
  await expect(page.getByRole("heading", { name: `Prove you control ${domain}` })).toBeVisible();
  const exact = page.locator(".proof-file code").nth(1);
  await expect(exact).toHaveText(/^[a-f0-9]{40}$/u);
  return exact.innerText();
}

async function capture(page: Page, info: TestInfo, screen: string) {
  if (process.env.METTLES_F19_CAPTURE !== "1") return;
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: info.outputPath(`${screen}-${info.project.name}.png`), fullPage: true, scale: "css" });
}

test("proves with DNS or file, never shares proof between workspaces, and ends after two weekly misses", async ({ page, request, browser }, info) => {
  test.setTimeout(75_000);
  const email = await sitesAccount(page, info.project.name === "phone" ? "192.0.2.191" : "192.0.2.193");
  await fixture(request, "reset");
  const ownerToken = await openProof(page);
  await expect(page.getByText(`mettles-site=${ownerToken}`, { exact: true })).toBeVisible();
  await expect(page.getByText(path, { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Not found yet" })).toBeVisible();
  const copy = page.getByRole("button", { name: "Copy value", exact: true });
  await copy.focus();
  await page.keyboard.press("Tab");
  const check = page.getByRole("button", { name: "Check now", exact: true });
  await expect(check).toBeFocused();
  await expect(check).toHaveCSS("outline-style", "solid");
  await check.blur();
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: sitesOrigin });
  for (const [button, value] of [["Copy value", `mettles-site=${ownerToken}`], ["Copy address", path], ["Copy content", ownerToken]]) {
    await page.getByRole("button", { name: button, exact: true }).click();
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(value);
  }
  await page.reload();
  await capture(page, info, "Prove");

  const other = await browser.newContext();
  const sql = postgres(process.env.TEST_DATABASE_URL!, { max: 1 });
  try {
    await fixture(request, "dns", ownerToken);
    await tick(request);
    await page.reload();
    await expect(page.getByRole("heading", { name: "Site proved", exact: true })).toBeVisible();
    await expect(page.getByText("We found your DNS record.", { exact: false })).toBeVisible();
    expect((await emailWith(email, `Site proved: ${domain}`)).text).toContain("You can test forms on this site.");

    const second = await other.newPage();
    const secondEmail = await sitesAccount(second, info.project.name === "phone" ? "192.0.2.192" : "192.0.2.194");
    const secondToken = await openProof(second);
    expect(secondToken).not.toEqual(ownerToken);
    await second.getByRole("button", { name: "Check now", exact: true }).click();
    await expect(second).toHaveURL(prove + "?message=missing");
    await expect(second.getByRole("heading", { name: "Not found yet" })).toBeVisible();
    const rows = await sql`select site_proofs.id, users.email from site_proofs
      join workspaces on workspaces.id = site_proofs.workspace_id join users on users.id = workspaces.owner_id
      join sites on sites.id = site_proofs.site_id where sites.domain = ${domain} and users.email in (${email}, ${secondEmail})`;
    const first = rows.find(row => row.email === email);
    const secondRow = rows.find(row => row.email === secondEmail);
    expect(first).toBeDefined();
    expect(secondRow).toBeDefined();
    await fixture(request, "file", secondToken);
    await sql`update site_proofs set last_checked_at = now() - interval '61 seconds' where id = ${secondRow!.id}`;
    await second.getByRole("button", { name: "Check now", exact: true }).click();
    await expect(second).toHaveURL(prove + "?message=proved");
    await expect(second.getByText("We found your verification file.", { exact: false })).toBeVisible();
    await second.goto(account);
    await expect(second.getByRole("heading", { name: "Sites you’ve proved you control" })).toBeVisible();
    await expect(second.getByText("Forms can be tested here", { exact: true })).toBeVisible();
    await capture(second, info, "Account");

    await fixture(request, "reset");
    await sql`update site_proofs set last_checked_at = now() - interval '61 seconds' where id = ${first!.id}`;
    await page.goto(prove);
    await page.getByRole("button", { name: "Check now", exact: true }).click();
    await expect(page.getByRole("status")).toContainText("Two scheduled misses are needed before proof ends.");
    await expect(page.getByRole("heading", { name: "Site proved", exact: true })).toBeVisible();
    await sql`update site_proofs set next_at = now() where id = ${first!.id}`;
    await tick(request);
    const [once] = await sql`select status, first_miss_at from site_proofs where id = ${first!.id}`;
    expect(once).toMatchObject({ status: "proved" });
    expect(once!.first_miss_at).toBeTruthy();
    await sql`update site_proofs set first_miss_at = now() - interval '7 days', next_at = now() where id = ${first!.id}`;
    await tick(request);
    const lost = await emailWith(email, `Site proof lost: ${domain}`);
    expect(lost.text).toContain("Form tests are paused.");
    await page.goto(prove);
    await expect(page.getByRole("heading", { name: "Proof of control expired" })).toBeVisible();
    await expect(page.getByText("Form tests are paused.", { exact: false })).toBeVisible();
    await capture(page, info, "States2");
    await page.goto(account);
    await expect(page.getByRole("link", { name: "Prove this site again" })).toBeVisible();
    await second.reload();
    await expect(second.getByText("Forms can be tested here", { exact: true })).toBeVisible();
  } finally {
    await fixture(request, "reset");
    await sql.end();
    await other.close();
  }
});

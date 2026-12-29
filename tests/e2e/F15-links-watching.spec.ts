import { randomUUID } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type APIRequestContext, type Page, type TestInfo } from "@playwright/test";
import postgres from "postgres";
import { payForSites, reviewSites, sitesAccount, sitesOrigin } from "../setup/sites-browser";

const domain = "alpha.example";
const path = sitesOrigin + `/app/sites/${domain}`;
const token = "test-checker-token-at-least-32-characters";
const tasks = "test-tasks-token-at-least-32-characters-ok";

async function fixture(api: APIRequestContext, mode: "normal" | "broken" | "unavailable") {
  const result = await api.post(`http://127.0.0.1:4413/links-watch/${mode}`, { headers: { "x-checker-token": token } });
  expect(result.status()).toBe(204);
}

async function capture(page: Page, testInfo: TestInfo, name: string) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(page.viewportSize()?.width);
  if (process.env.METTLES_F15_CAPTURE === "1") {
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: testInfo.outputPath(`${name}-${testInfo.project.name}.png`), fullPage: true, scale: "css" });
  }
}

async function findMessage(address: string, subject: string) {
  const folder = process.env.METTLES_E2E_MAIL!;
  let selected: { text: string; html: string } | undefined;
  await expect.poll(async () => {
    for (const file of await readdir(folder)) {
      if (!file.endsWith(".json")) continue;
      const message = JSON.parse(await readFile(join(folder, file), "utf8"));
      if (message.to === address && message.subject === subject) selected = message;
    }
    return Boolean(selected);
  }).toBeTruthy();
  return selected!;
}

test("watches only the added page, confirms two links, sends one digest, and preserves results when loading fails", async ({ page, browser, request }, info) => {
  test.setTimeout(65_000);
  const owner = await sitesAccount(page, info.project.name === "phone" ? "192.0.2.151" : "192.0.2.152");
  await payForSites(page, "Solo");
  const address = `links-${randomUUID().slice(0, 8)}@alerts.example`;
  const db = postgres(process.env.TEST_DATABASE_URL!, { max: 1 });
  await fixture(request, "normal");
  try {
    await page.goto(sitesOrigin + "/app/settings/alerts");
    await page.getByLabel("Email address", { exact: true }).fill(address);
    await page.getByRole("button", { name: "Add email address" }).click();
    const invite = await findMessage(address, "Confirm your Mettles alerts");
    const confirmation = invite.text.match(/Confirm alerts: (\S+)/u)?.[1];
    expect(confirmation).toBeTruthy();
    await page.goto(confirmation!);
    await page.getByRole("button", { name: "Confirm alerts" }).click();
    await expect(page.getByRole("status")).toHaveText("Email alerts confirmed");

    await page.goto(sitesOrigin + "/app/sites/add");
    await reviewSites(page, domain);
    await page.getByRole("button", { name: "Watch 1 site" }).click();
    await expect(page).toHaveURL(sitesOrigin + "/app/sites");
    await page.getByRole("link", { name: domain, exact: true }).click();
    await expect(page.getByText("No pages yet", { exact: true })).toBeVisible();
    await page.getByRole("link", { name: "Add a page" }).click();
    await expect(page.getByLabel("Page address")).toHaveValue(`https://${domain}/`);
    await page.getByLabel("Page address").fill("/hub");
    await page.getByLabel("Links to skip (optional)").fill("/skipped");
    await page.getByRole("button", { name: "Start checking" }).click();
    await expect(page.getByRole("heading", { name: "4 links found" })).toBeVisible();
    await expect(page.getByText("1 of 5 pages used", { exact: true })).toBeVisible();
    await expect(page.getByText("3 stay on this site and 1 goes to other sites.")).toBeVisible();
    await capture(page, info, "AddPage");
    await page.getByRole("link", { name: "See all links" }).click();

    const table = page.getByRole("table", { name: "Links on this page" });
    await expect(table.getByRole("row")).toHaveCount(5);
    await expect(table.getByText("Couldn’t be checked", { exact: true })).toHaveCount(1);
    await expect(table.getByText(/Skipped|Log out/u)).toHaveCount(0);

    await fixture(request, "broken");
    await page.getByRole("button", { name: "Check now" }).click();
    await expect(table.getByText("Waiting for a second check", { exact: true })).toHaveCount(2);
    const [stored] = await db`select link_pages.id, link_pages.workspace_id, monitors.id as monitor
      from link_pages join workspaces on workspaces.id = link_pages.workspace_id
      join users on users.id = workspaces.owner_id
      join monitors on monitors.link_page_id = link_pages.id where users.email = ${owner}`;
    const delayed = await db`update link_results set candidate_at = now() - interval '10 minutes'
      where page_id = ${stored!.id} and candidate_at is not null returning id`;
    expect(delayed).toHaveLength(2);
    await db`update monitors set next_at = now() where id = ${stored!.monitor}`;
    const tick = await request.post("http://localhost:4411/tick", { headers: { "x-tasks-token": tasks } });
    expect(tick.status()).toBe(200);
    await page.reload();
    await expect(table.getByRole("row").nth(1)).toContainText(/Missing file|New destination/u);
    await expect(table.getByRole("row").nth(2)).toContainText(/Missing file|New destination/u);
    await capture(page, info, "LinkPage");

    const mail = await findMessage(address, `Fix this week: ${domain}`);
    expect(mail.text).toContain("2 links need fixing");
    expect(mail.text).toContain("Download the menu");
    expect(mail.text).toContain("goes somewhere new");
    expect(mail.text).toContain("We send broken links together, once a day.");
    if (process.env.METTLES_F15_CAPTURE === "1") {
      const preview = await browser.newPage({ viewport: { width: info.project.name === "phone" ? 390 : 680, height: 820 } });
      try {
        await preview.setContent(mail.html);
        await capture(preview, info, "EmailLinks");
      } finally {
        await preview.close();
      }
    }

    await fixture(request, "unavailable");
    await db`update sites set manual_check_at = now() - interval '61 seconds' where workspace_id = ${stored!.workspace_id} and domain = ${domain}`;
    await page.getByRole("button", { name: "Check now" }).click();
    await expect(page.getByRole("heading", { name: "The page didn’t open" })).toBeVisible();
    await expect(page.getByText("We’ll try again in an hour. The last good result is still shown.")).toBeVisible();
    await expect(table.getByRole("row")).toHaveCount(5);
    await capture(page, info, "States2");
    await fixture(request, "broken");
    await page.goto(path);
    await expect(page.getByRole("heading", { name: "2 links need fixing" })).toBeVisible();
    await capture(page, info, "SiteFern");
    await page.getByRole("button", { name: "This was expected" }).click();
    await expect(page.getByRole("heading", { name: "1 link needs fixing" })).toBeVisible();
    await page.getByRole("button", { name: "Ignore this link" }).click();
    await expect(page.getByText("Nothing needs you on this site", { exact: true })).toBeVisible();
    await page.getByRole("link", { name: "See all links" }).click();
    await expect(table.getByRole("row")).toHaveCount(4);
    await page.getByText("Stop checking this page", { exact: true }).click();
    await page.getByRole("button", { name: "Stop checking", exact: true }).click();
    await expect(page.getByRole("heading", { name: "No pages yet" })).toBeVisible();
  } finally {
    await fixture(request, "normal");
    await db.end();
  }
});

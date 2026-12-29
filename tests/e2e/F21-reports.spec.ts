import { expect, test, type Page, type TestInfo } from "@playwright/test";
import postgres from "postgres";
import { payForSites, reviewSites, sitesAccount, sitesOrigin } from "../setup/sites-browser";

const domain = "alpha.example";
const other = "beta.example";
const reports = sitesOrigin + "/app/reports";
const unavailable = "This report isn’t available";
const evidence = () => process.env.METTLES_F21_CAPTURE === "1";

async function capture(page: Page, info: TestInfo, name: string) {
  if (!evidence()) return;
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: info.outputPath(`${name}-${info.project.name}.png`), fullPage: true, scale: "css" });
}

async function reportLink(page: Page, host: string) {
  const link = page.getByRole("link", { name: `View report for ${host}`, exact: true });
  await expect(link).toBeVisible();
  return new URL((await link.getAttribute("href"))!, sitesOrigin).href;
}

async function missing(publicPage: Page, url: string) {
  const response = await publicPage.goto(url);
  expect(response?.status()).toBe(404);
  expect(response?.headers()["referrer-policy"]).toBe("no-referrer");
  await expect(publicPage.getByRole("heading", { name: unavailable, exact: true })).toBeVisible();
  await expect(publicPage.getByText("Ask the person who sent it for a new one.", { exact: true })).toBeVisible();
  return publicPage.locator("main").innerText();
}

async function printReport(page: Page, info: TestInfo) {
  await page.emulateMedia({ media: "print" });
  const rows = page.getByRole("table", { name: "Changes in the last 30 days" }).locator("tbody tr");
  await expect(rows).toHaveCount(24);
  for (const row of await rows.all()) {
    await expect(row).toHaveCSS("break-inside", "avoid");
    expect((await row.boundingBox())!.height).toBeLessThan(900);
  }
  for (const [format, box] of [["Letter", /\/MediaBox\s*\[0 0 612 792\]/u],
    ["A4", /\/MediaBox\s*\[0 0 59[45](?:\.\d+)? 84[12](?:\.\d+)?\]/u]] as const) {
    const file = evidence() && info.project.name === "desktop" ? info.outputPath(`ClientReport-${format}.pdf`) : undefined;
    const printed = await page.pdf({ format, path: file, printBackground: true });
    const pdf = printed.toString("latin1");
    expect(pdf).toMatch(box);
    expect([...pdf.matchAll(/\/Type \/Page\b/gu)].length).toBeGreaterThan(1);
  }
  await page.emulateMedia({ media: "screen" });
}

test("shares a read-only report and enforces revocation, removal, and the current plan on every visit", async ({ page, browser }, info) => {
  test.setTimeout(90_000);
  const email = await sitesAccount(page, info.project.name === "phone" ? "192.0.2.197" : "192.0.2.198");
  await payForSites(page, "Agency");
  await page.goto(sitesOrigin + "/app/settings/account");
  await page.getByLabel("Name for reports", { exact: true }).fill("Cedar Web Studio");
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Account details saved.");
  await page.goto(sitesOrigin + "/app/sites/add");
  await reviewSites(page, `${domain}\n${other}`);
  await page.getByRole("button", { name: "Watch 2 sites", exact: true }).click();
  await expect(page).toHaveURL(sitesOrigin + "/app/sites");

  const sql = postgres(process.env.TEST_DATABASE_URL!, { max: 1 });
  const visitor = await browser.newContext({ viewport: { width: info.project.name === "phone" ? 390 : 1000, height: 844 } });
  try {
    const [site] = await sql`select sites.id, sites.workspace_id, monitors.id as monitor from sites
      join workspaces on workspaces.id = sites.workspace_id
      join users on users.id = workspaces.owner_id
      join monitors on monitors.site_id = sites.id and monitors.kind = 'records'
      where users.email = ${email} and sites.domain = ${domain}`;
    const [secondary] = await sql`select id from sites where workspace_id = ${site!.workspace_id} and domain = ${other}`;
    const raw = sql.json({ type: "records", values: ["v=spf1 include:private.example -all", "inbox@private.example", "https://private.example/login"] });
    await sql`update monitors set last_state = 'known' where id = ${site!.monitor}`;
    await sql`insert into observations (workspace_id,monitor_id,signal,value,first_seen,last_seen)
      values (${site!.workspace_id}, ${site!.monitor}, 'spf', ${raw}, now(), now())`;
    const [issue] = await sql`insert into issues (workspace_id,monitor_id,signal,urgency,"after",opened_at,closed_at,closed_as)
      values (${site!.workspace_id}, ${site!.monitor}, 'spf', 'now', ${raw}, now() - interval '2 days', now(), 'fixed') returning id`;
    await sql`insert into changes (workspace_id,monitor_id,issue_id,kind,urgency,occurred_at,"after")
      values (${site!.workspace_id}, ${site!.monitor}, ${issue!.id}, 'fixed', 'now', now() - interval '1 day', ${raw}),
      (${site!.workspace_id}, ${site!.monitor}, ${issue!.id}, 'opened', 'now', now() - interval '2 days', ${raw})`;

    await page.goto(`${sitesOrigin}/app/sites/${domain}`);
    await page.getByRole("link", { name: "Create client report", exact: true }).click();
    await expect(page.getByLabel("Site", { exact: true })).toHaveValue(site!.id);
    for (const label of ["Links", "Forms", "Security headers"]) await page.getByLabel(label, { exact: true }).uncheck();
    const pending = page.waitForRequest(request => request.method() === "POST" && new URL(request.url()).pathname === "/app/reports");
    await page.getByRole("button", { name: "Create link", exact: true }).click();
    const createRequest = await pending;
    await expect(page.getByRole("status")).toHaveText("Report link created.");
    const alpha = await reportLink(page, domain);
    await capture(page, info, "Reports");
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: sitesOrigin });
    await page.getByRole("button", { name: "Copy link", exact: true }).click();
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(alpha);

    const publicPage = await visitor.newPage();
    const response = await publicPage.goto(alpha);
    expect(response?.status()).toBe(200);
    expect(response?.headers()["x-robots-tag"]).toBe("noindex, nofollow");
    expect(response?.headers()["referrer-policy"]).toBe("no-referrer");
    await expect(publicPage.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex, nofollow");
    await expect(publicPage.getByRole("heading", { name: `${domain} has no open issues` })).toBeVisible();
    await expect(publicPage.getByText("Shared by Cedar Web Studio")).toBeVisible();
    await expect(publicPage.getByText(/doesn’t guarantee that mail reaches the inbox/u)).toBeVisible();
    await expect(publicPage.getByText("SPF recovered", { exact: true })).toBeVisible();
    const html = await response!.text();
    for (const value of [email, other, "inbox@private.example", "https://private.example/login", "/ping/", "/app/sites/", "Security headers", "Forms"]) {
      expect(html).not.toContain(value);
    }
    expect(await publicPage.evaluate(() => document.documentElement.scrollWidth === document.documentElement.clientWidth)).toBe(true);
    await capture(publicPage, info, "ClientReport");
    await sql`insert into changes (workspace_id,monitor_id,issue_id,kind,urgency,occurred_at,"after")
      select ${site!.workspace_id}, ${site!.monitor}, ${issue!.id}, 'fixed', 'now', now() - n * interval '1 hour', ${raw}
      from generate_series(1,22) as n`;
    await publicPage.reload();
    await printReport(publicPage, info);

    const wrong = await missing(publicPage, sitesOrigin + "/report/" + "A".repeat(43));
    await page.getByText("Turn off", { exact: true }).click();
    await expect(page.getByRole("heading", { name: "Turn off this report?" })).toBeVisible();
    await page.getByRole("button", { name: "Keep it on", exact: true }).click();
    expect((await publicPage.goto(alpha))?.status()).toBe(200);
    await page.getByText("Turn off", { exact: true }).click();
    await page.getByRole("button", { name: "Turn off this report", exact: true }).click();
    await expect(page).toHaveURL(reports + "?message=off");
    await expect(page.getByRole("status")).toHaveText("Report turned off.");
    expect(await missing(publicPage, alpha)).toBe(wrong);
    await capture(publicPage, info, "States2");

    await page.getByLabel("Site", { exact: true }).selectOption(site!.id);
    await page.getByRole("button", { name: "Create link", exact: true }).click();
    const removed = await reportLink(page, domain);
    await page.getByLabel("Site", { exact: true }).selectOption(secondary!.id);
    await page.getByRole("button", { name: "Create link", exact: true }).click();
    const downgraded = await reportLink(page, other);

    await page.goto(sitesOrigin + "/app/sites/remove");
    await page.getByRole("checkbox", { name: /alpha\.example/u }).check();
    await page.getByText("Remove 1 site", { exact: true }).click();
    await page.getByRole("button", { name: "Remove 1 site now", exact: true }).click();
    await expect(page).toHaveURL(sitesOrigin + "/app/sites");
    expect(await missing(publicPage, removed)).toBe(wrong);
    expect((await publicPage.goto(downgraded))?.status()).toBe(200);
    await sql`update subscriptions set plan = 'solo' where workspace_id = ${site!.workspace_id}`;
    expect(await missing(publicPage, downgraded)).toBe(wrong);
    await page.goto(reports);
    await expect(page.getByRole("heading", { name: "Client reports are part of Agency", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Create link", exact: true })).toHaveCount(0);

    const headers = await createRequest.allHeaders();
    const original = createRequest.postDataBuffer()!.toString();
    expect(original).toContain(site!.id);
    const [before] = await sql`select count(*)::integer as count from reports where workspace_id = ${site!.workspace_id}`;
    const replay = await page.request.post(reports, {
      data: Buffer.from(original.replaceAll(site!.id, secondary!.id)), maxRedirects: 0,
      headers: {
        origin: sitesOrigin, accept: "text/x-component", "content-type": headers["content-type"]!,
        "next-action": headers["next-action"]!, "next-router-state-tree": headers["next-router-state-tree"]!,
      },
    });
    const target = replay.headers()["x-action-redirect"] ?? replay.headers()["location"];
    expect(target).toContain("/app/reports?message=plan");
    const [after] = await sql`select count(*)::integer as count from reports where workspace_id = ${site!.workspace_id}`;
    expect(after?.count).toBe(before?.count);
  } finally {
    await visitor.close();
    await sql.end();
  }
});

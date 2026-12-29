import { expect, test, type APIRequestContext, type Page, type TestInfo } from "@playwright/test";
import postgres from "postgres";
import { payForSites, reviewSites, sitesAccount, sitesOrigin } from "../setup/sites-browser";

const domain = "alpha.example";
const detail = sitesOrigin + `/app/sites/${domain}`;
const token = "test-checker-token-at-least-32-characters";
const tasksToken = "test-tasks-token-at-least-32-characters-ok";

async function capture(page: Page, info: TestInfo, name: string) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(page.viewportSize()?.width);
  if (process.env.METTLES_F13_CAPTURE === "1") {
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: info.outputPath(`${name}-${info.project.name}.png`), fullPage: true, scale: "css" });
  }
}

async function setFixture(request: APIRequestContext, path: string) {
  const response = await request.post(`http://127.0.0.1:4413${path}`, { headers: { "x-checker-token": token } });
  expect(response.status()).toBe(204);
}

async function tick(request: APIRequestContext) {
  const response = await request.post("http://localhost:4411/tick", { headers: { "x-tasks-token": tasksToken } });
  expect(response.status()).toBe(200);
  return response.json();
}

async function workspace(page: Page, info: TestInfo, list: string[], testNumber: number) {
  const net = info.project.name === "phone" ? 0 : 1;
  const email = await sitesAccount(page, `192.0.2.${131 + testNumber * 2 + net}`);
  await payForSites(page, "Solo");
  await page.goto(sitesOrigin + "/app/sites/add");
  await reviewSites(page, list.join("\n"));
  await page.getByRole("button", { name: list.length === 1 ? "Watch 1 site" : `Watch ${list.length} sites` }).click();
  await expect(page).toHaveURL(sitesOrigin + "/app/sites");
  const db = postgres(process.env.TEST_DATABASE_URL!, { max: 1 });
  const [id] = await db`select workspaces.id from workspaces join users on users.id = workspaces.owner_id where users.email = ${email}`;
  return { db, workspaceId: String(id!.id) };
}

async function dueRecords(db: ReturnType<typeof postgres>, workspaceId: string) {
  await db`update monitors set next_at = now() - interval '1 second'
    from sites where monitors.site_id = sites.id and monitors.workspace_id = ${workspaceId}
    and sites.domain = ${domain} and monitors.kind = 'records'`;
}

async function confirmFromLaterTick(db: ReturnType<typeof postgres>, workspaceId: string, request: APIRequestContext, signal: "mx" | "dmarc") {
  // F12's clock tests cover the four-minute boundary. Move only this pending reading back.
  const pending = await db`update baselines set candidate_at = now() - interval '4 minutes'
    where workspace_id = ${workspaceId} and signal = ${signal} and candidate_at is not null returning signal`;
  expect(pending).toHaveLength(1);
  await dueRecords(db, workspaceId);
  await tick(request);
}

test("opens an MX issue from To fix, shares only public steps, checks again with a site limit, and shows its recovery", async ({ page, request, context }, info) => {
  test.setTimeout(60_000);
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await setFixture(request, "/mx/normal");
  await setFixture(request, "/dmarc/present");
  const { db, workspaceId } = await workspace(page, info, [domain, "beta.example"], 0);
  try {
    expect((await tick(request)).done.watched).toBeGreaterThanOrEqual(6);
    await page.goto(sitesOrigin + "/app");
    await expect(page.getByRole("heading", { name: "Nothing needs you right now" })).toBeVisible();
    await expect(page.getByText("All 2 sites were checked in the last hour.")).toBeVisible();
    await capture(page, info, "States");
    await page.goto(detail);
    await expect(page.getByText("Nothing needs you on this site", { exact: true })).toBeVisible();
    await capture(page, info, "SiteNorth");

    await setFixture(request, "/mx/changed");
    await dueRecords(db, workspaceId);
    await tick(request);
    await page.goto(sitesOrigin + "/app");
    await expect(page.getByRole("heading", { name: "Nothing needs you right now" })).toBeVisible();
    await page.goto(detail);
    const mailReadings = page.getByRole("listitem").filter({ hasText: "Mail records" });
    await expect(mailReadings).toContainText("Waiting for a second check");
    await expect(mailReadings).not.toContainText("unchanged");
    await confirmFromLaterTick(db, workspaceId, request, "mx");

    // The worker already verifies certificate dates in F12. Use one saved reminder to review this state.
    const [cert] = await db`insert into issues (workspace_id, monitor_id, signal, urgency, after, opened_at, reminders)
      select ${workspaceId}, monitors.id, 'certificate', 'this_week',
        jsonb_build_object('type', 'certificate', 'validFrom', now() - interval '60 days', 'validTo', now() + interval '7 days', 'problem', null),
        now(), '[7]'::jsonb from monitors join sites on sites.id = monitors.site_id
        where monitors.workspace_id = ${workspaceId} and sites.domain = 'beta.example' and monitors.kind = 'certificate' returning id`;
    await page.goto(sitesOrigin + "/app");
    await expect(page.getByRole("heading", { name: "2 things to fix" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Do these now" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Fix these this week" })).toBeVisible();
    await capture(page, info, "Overview");
    const certRow = page.getByRole("link", { name: /The certificate expires in 7 days.*beta.example/ });
    await expect(certRow).toHaveAttribute("href", new RegExp(`/app/sites/beta.example#issue-${cert!.id}$`));
    await certRow.click();
    await expect(page.getByRole("heading", { name: "The certificate expires in 7 days" })).toBeVisible();
    await capture(page, info, "SiteBright");
    await db`delete from issues where id = ${cert!.id} and workspace_id = ${workspaceId}`;

    await page.goto(sitesOrigin + "/app");
    await page.getByRole("link", { name: /Incoming mail goes to a different server.*alpha.example/ }).click();
    await expect(page).toHaveURL(/\/app\/sites\/alpha.example#issue-/u);
    const fix = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Incoming mail goes to a different server" }) });
    await expect(fix.getByText("10 beta.example", { exact: true })).toBeVisible();
    await expect(fix.getByText("10 gamma.example", { exact: true })).toBeVisible();
    await capture(page, info, "Domain");
    await fix.getByText("Send these steps to someone", { exact: true }).click();
    const mail = decodeURIComponent((await fix.getByRole("link", { name: "Open email" }).getAttribute("href"))!);
    expect(mail).toContain("alpha.example");
    expect(mail).toContain("10 beta.example");
    expect(mail).not.toMatch(/\/app\/|issue-|localhost/u);
    await fix.getByRole("button", { name: "Copy steps" }).click();
    const shareBody = new URL((await fix.getByRole("link", { name: "Open email" }).getAttribute("href"))!).searchParams.get("body");
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(shareBody);

    await fix.getByRole("button", { name: "I fixed it, check now" }).click();
    await expect(page.getByRole("status").filter({ hasText: "The issue is still there." })).toBeVisible();
    await fix.getByRole("button", { name: "I fixed it, check now" }).click();
    await expect(page.getByRole("status").filter({ hasText: "You can check this site once a minute." })).toBeVisible();
    await setFixture(request, "/mx/normal");
    await db`update sites set manual_check_at = now() - interval '61 seconds' where workspace_id = ${workspaceId} and domain = ${domain}`;
    await fix.getByRole("button", { name: "I fixed it, check now" }).click();
    await expect(page.getByRole("status")).toHaveText("The issue is fixed.");
    await expect(fix).toHaveCount(0);
    await expect(page.getByText("MX record fixed", { exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Recent changes" })).toBeVisible();
    await page.goto(sitesOrigin + "/app");
    await expect(page.getByRole("heading", { name: "Nothing needs you right now" })).toBeVisible();
  } finally {
    await db.end();
    await setFixture(request, "/mx/default");
    await setFixture(request, "/dmarc/missing");
  }
});

test("undoes an accepted change, saves site choices and a selector, pauses, resumes, and removes with a warning", async ({ page, request }, info) => {
  test.setTimeout(60_000);
  await setFixture(request, "/dmarc/present");
  const { db, workspaceId } = await workspace(page, info, [domain], 1);
  try {
    await tick(request);
    await setFixture(request, "/dmarc/missing");
    await dueRecords(db, workspaceId);
    await tick(request);
    await confirmFromLaterTick(db, workspaceId, request, "dmarc");
    await page.goto(detail);
    await expect(page.getByRole("heading", { name: "The DMARC record was removed" })).toBeVisible();
    await expect(page.getByText("_dmarc", { exact: true })).toBeVisible();
    await capture(page, info, "SiteOak");
    await page.getByRole("button", { name: "This was expected" }).click();
    await expect(page.getByRole("status")).toHaveText("Change marked as expected. You can undo this in Recent changes.");
    await expect(page.getByText("Got it", { exact: true })).toBeVisible();
    await expect(page.getByText("Nothing needs you on this site", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await expect(page.getByRole("heading", { name: "The DMARC record was removed" })).toBeVisible();

    await page.getByText("Settings for this site", { exact: true }).click();
    await page.getByLabel("DKIM selector").fill("bad/selector");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("status")).toHaveText("Enter a DKIM selector such as s1.");
    await page.getByLabel("DKIM selector").fill("s1");
    await page.getByRole("checkbox", { name: "Certificate", exact: true }).uncheck();
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("status")).toHaveText("Site settings saved.");
    await expect(page.getByLabel("DKIM selector")).toHaveValue("s1");
    await expect(page.getByRole("checkbox", { name: "Certificate", exact: true })).not.toBeChecked();
    await expect(page.getByText("Not checked", { exact: false }).filter({ hasText: "Certificate" }).first()).toBeVisible();

    await page.getByRole("button", { name: "Pause alerts for this site" }).click();
    await expect(page.getByRole("status")).toHaveText("Checks and alerts are paused for this site.");
    await page.getByRole("button", { name: "Resume alerts for this site" }).click();
    await expect(page.getByRole("status")).toHaveText("Checks and alerts have resumed for this site.");
    await expect(page.getByText(`This stops all checks for ${domain} and deletes its history.`)).toBeVisible();
    await page.getByText("Remove site", { exact: true }).click();
    await expect(page.getByRole("heading", { name: `Remove ${domain}?`, exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Remove this site now" }).click();
    await expect(page).toHaveURL(sitesOrigin + "/app/sites");
    await expect(page.getByText("No sites yet.", { exact: true })).toBeVisible();
    expect((await page.goto(detail))?.status()).toBe(404);
  } finally {
    await db.end();
    await setFixture(request, "/dmarc/missing");
  }
});

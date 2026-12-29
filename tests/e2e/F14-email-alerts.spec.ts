import { randomUUID } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type APIRequestContext, type Browser, type Page, type TestInfo } from "@playwright/test";
import postgres from "postgres";
import { payForSites, reviewSites, sitesAccount, sitesOrigin } from "../setup/sites-browser";

const path = sitesOrigin + "/app/settings/alerts";
const token = "test-checker-token-at-least-32-characters";
const tasks = "test-tasks-token-at-least-32-characters-ok";
type FakeEmail = { to: string; subject: string; text: string; html: string };

async function messages(to: string) {
  const directory = process.env.METTLES_E2E_MAIL!;
  const files = (await readdir(directory)).filter(file => file.endsWith(".json"));
  const contents = await Promise.all(files.map(async file => JSON.parse(await readFile(join(directory, file), "utf8")) as FakeEmail));
  return contents.filter(email => email.to === to);
}

async function emailWith(to: string, subject: string) {
  let found: FakeEmail | undefined;
  await expect.poll(async () => {
    found = (await messages(to)).find(email => email.subject === subject);
    return Boolean(found);
  }).toBe(true);
  return found!;
}

function actionHref(email: FakeEmail, label: string) {
  const line = email.text.split("\n").find(value => value.startsWith(label + ": "));
  expect(line).toBeTruthy();
  return line!.slice(label.length + 2);
}

async function fixture(request: APIRequestContext, verb: "normal" | "changed" | "default") {
  expect((await request.post(`http://127.0.0.1:4413/mx/${verb}`, { headers: { "x-checker-token": token } })).status()).toBe(204);
}

async function tick(request: APIRequestContext) {
  expect((await request.post("http://localhost:4411/tick", { headers: { "x-tasks-token": tasks } })).status()).toBe(200);
}

async function capture(page: Page, info: TestInfo, name: string) {
  if (process.env.METTLES_F14_CAPTURE === "1") {
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: info.outputPath(`${name}-${info.project.name}.png`), scale: "css", fullPage: true });
  }
}

async function previewEmail(browser: Browser, info: TestInfo, email: FakeEmail, name: string) {
  if (process.env.METTLES_F14_CAPTURE !== "1") return;
  const page = await browser.newPage({ viewport: { width: info.project.name === "phone" ? 390 : 680, height: 820 } });
  try {
    await page.setContent(email.html);
    await capture(page, info, name);
  } finally {
    await page.close();
  }
}

test("confirms a recipient, enforces the limit, sends change, reminder and fixed mail, and honors scoped email actions", async ({ page, browser, request }, info) => {
  test.setTimeout(65_000);
  const email = await sitesAccount(page, info.project.name === "phone" ? "192.0.2.141" : "192.0.2.142");
  await payForSites(page, "Solo");
  await page.goto(path);
  await expect(page.getByRole("heading", { name: "Alert settings" })).toBeVisible();
  await expect(page.getByRole("checkbox", { name: "Mail and DNS changes" })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: "Security header changes" })).not.toBeChecked();

  const to = `confirmed-${randomUUID().slice(0, 8)}@alerts.example`;
  const pending = `pending-${randomUUID().slice(0, 8)}@alerts.example`;
  const addAddress = async (address: string) => {
    await page.getByLabel("Email address", { exact: true }).fill(address);
    await page.getByRole("button", { name: "Add email address" }).click();
  };
  await addAddress(to);
  await expect(page.getByRole("status")).toContainText("Confirmation email queued.");
  const invite = await emailWith(to, "Confirm your Mettles alerts");
  const receiver = await browser.newContext();
  const sql = postgres(process.env.TEST_DATABASE_URL!, { max: 1 });
  try {
    const inbox = await receiver.newPage();
    const link = actionHref(invite, "Confirm alerts");
    const opened = await inbox.goto(link);
    expect(opened?.headers()["referrer-policy"]).toBe("no-referrer");
    await expect(inbox.getByRole("heading", { name: "Confirm your email alerts" })).toBeVisible();
    await page.reload();
    await expect(page.getByText("Waiting for confirmation", { exact: true })).toBeVisible();
    await inbox.getByRole("button", { name: "Confirm alerts", exact: true }).click();
    await expect(inbox.getByRole("status")).toHaveText("Email alerts confirmed");
    await page.reload();
    await expect(page.getByText("Confirmed", { exact: true })).toBeVisible();

    await addAddress(pending);
    await expect(page.getByRole("status")).toContainText("Confirmation email queued.");
    await expect(page.getByText(pending, { exact: true })).toBeVisible();
    await addAddress("over-limit@alerts.example");
    await expect(page.getByRole("status")).toHaveText("You’ve reached your plan’s email recipient limit.");
    await expect(page.getByText("2 of 2 email addresses used", { exact: true })).toBeVisible();
    await page.getByLabel("From", { exact: true }).fill("21:00");
    await page.getByLabel("Until", { exact: true }).fill("07:00");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByRole("status")).toHaveText("Alert settings saved.");
    await expect(page.getByLabel("Until", { exact: true })).toHaveValue("07:00");
    await capture(page, info, "Alerts");
    await page.getByLabel("From", { exact: true }).fill("");
    await page.getByLabel("Until", { exact: true }).fill("");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByRole("status")).toHaveText("Alert settings saved.");
    await page.getByRole("button", { name: "Send a test alert" }).click();
    await expect(page.getByRole("status")).toHaveText("Test alert queued.");
    await emailWith(to, "Mettles test alert");
    expect((await messages(pending)).map(item => item.subject)).toEqual(["Confirm your Mettles alerts"]);

    await fixture(request, "normal");
    await page.goto(sitesOrigin + "/app/sites/add");
    await reviewSites(page, "alpha.example\nbeta.example");
    await page.getByRole("button", { name: "Watch 2 sites" }).click();
    await expect(page).toHaveURL(sitesOrigin + "/app/sites");
    const [workspace] = await sql`select workspaces.id from workspaces join users on users.id = workspaces.owner_id where users.email = ${email}`;
    const id = workspace!.id;
    const [recordMonitor] = await sql`select monitors.id from monitors join sites on sites.id = monitors.site_id
      where monitors.workspace_id = ${id} and sites.domain = 'alpha.example' and monitors.kind = 'records'`;
    await tick(request);
    await fixture(request, "changed");
    await sql`update monitors set next_at = now() where id = ${recordMonitor!.id}`;
    await tick(request);
    expect((await messages(to)).some(item => item.subject === "Urgent: alpha.example")).toBe(false);
    const confirmed = await sql`update baselines set candidate_at = now() - interval '4 minutes'
      where monitor_id = ${recordMonitor!.id} and signal = 'mx' and candidate_at is not null returning signal`;
    expect(confirmed).toHaveLength(1);
    await sql`update monitors set next_at = now() where id = ${recordMonitor!.id}`;
    await tick(request);
    const alert = await emailWith(to, "Urgent: alpha.example");
    expect(alert.text).toContain("Before: 10 beta.example");
    expect(alert.text).toContain("Now: 10 gamma.example");
    await previewEmail(browser, info, alert, "Email");

    await fixture(request, "normal");
    await sql`update monitors set next_at = now() where id = ${recordMonitor!.id}`;
    await tick(request);
    const fixed = await emailWith(to, "Fixed: alpha.example");
    expect(fixed.text).toContain("Mail is going to the right server again");
    await previewEmail(browser, info, fixed, "EmailFixed");

    const [certMonitor] = await sql`update monitors set next_at = now() + interval '1 day'
      from sites where monitors.site_id = sites.id and monitors.workspace_id = ${id}
      and sites.domain = 'beta.example' and monitors.kind = 'certificate' returning monitors.id`;
    const [cert] = await sql`insert into issues (workspace_id, monitor_id, signal, urgency, after, opened_at, reminders)
      values (${id}, ${certMonitor!.id}, 'certificate', 'this_week',
        jsonb_build_object('type', 'certificate', 'validFrom', now() - interval '60 days', 'validTo', now() + interval '7 days', 'problem', null),
        now(), '[7]'::jsonb) returning id, after`;
    await sql`insert into changes (workspace_id, monitor_id, issue_id, kind, before, after, urgency, occurred_at, milestone)
      values (${id}, ${certMonitor!.id}, ${cert!.id}, 'reminder', null, ${sql.json(cert!.after)}, 'this_week', now(), 7)`;
    await tick(request);
    const reminder = await emailWith(to, "Fix this week: beta.example");
    expect(reminder.text).toContain("The certificate expires in 7 days");
    await previewEmail(browser, info, reminder, "EmailCert");

    await inbox.goto(actionHref(reminder, "This was expected"));
    await expect(inbox.getByRole("heading", { name: "Mark this change as expected" })).toBeVisible();
    const [stillOpen] = await sql`select closed_as from issues where id = ${cert!.id}`;
    expect(stillOpen?.closed_as).toBeNull();
    await inbox.getByRole("button", { name: "Mark as expected" }).click();
    await expect(inbox.getByRole("status")).toHaveText("Change marked as expected");
    const [accepted] = await sql`select closed_as from issues where id = ${cert!.id}`;
    expect(accepted?.closed_as).toBe("expected");

    await inbox.goto(actionHref(fixed, "Stop these alerts"));
    await expect(inbox.getByRole("heading", { name: "Stop these email alerts" })).toBeVisible();
    await page.goto(path);
    await expect(page.getByText(to, { exact: true })).toBeVisible();
    await inbox.getByRole("button", { name: "Stop alerts" }).click();
    await expect(inbox.getByRole("status")).toHaveText("Email alerts stopped");
    await page.reload();
    await expect(page.getByText(to, { exact: true })).toHaveCount(0);
    await expect(page.getByText(pending, { exact: true })).toBeVisible();
    expect((await messages(pending)).map(item => item.subject)).toEqual(["Confirm your Mettles alerts"]);
  } finally {
    await receiver.close();
    await sql.end();
    await fixture(request, "default");
  }
});

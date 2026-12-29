import { randomUUID } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type APIRequestContext, type Browser, type Page, type TestInfo } from "@playwright/test";
import postgres from "postgres";
import { payForSites, reviewSites, sitesAccount, sitesOrigin } from "../setup/sites-browser";

const root = sitesOrigin + "/app/jobs";
const jobName = "Millstreet nightly backup";
type FakeEmail = { to: string; subject: string; text: string; html: string };

async function messages(address: string) {
  const directory = process.env.METTLES_E2E_MAIL!;
  const files = (await readdir(directory)).filter(file => file.endsWith(".json"));
  const mail = await Promise.all(files.map(async file => JSON.parse(await readFile(join(directory, file), "utf8")) as FakeEmail));
  return mail.filter(email => email.to === address);
}

async function emailWith(address: string, subject: string) {
  let found: FakeEmail | undefined;
  await expect.poll(async () => {
    found = (await messages(address)).find(email => email.subject === subject);
    return Boolean(found);
  }).toBe(true);
  return found!;
}

async function tick(request: APIRequestContext) {
  const response = await request.post("http://localhost:4411/tick", {
    headers: { "x-tasks-token": "test-tasks-token-at-least-32-characters-ok" },
  });
  expect(response.status()).toBe(200);
}

async function capture(page: Page, info: TestInfo, screen: string) {
  if (process.env.METTLES_F17_CAPTURE !== "1") return;
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: info.outputPath(`${screen}-${info.project.name}.png`), fullPage: true, scale: "css" });
}

async function captureEmail(browser: Browser, info: TestInfo, email: FakeEmail) {
  if (process.env.METTLES_F17_CAPTURE !== "1") return;
  const page = await browser.newPage({ viewport: { width: info.project.name === "phone" ? 390 : 680, height: 820 } });
  try {
    await page.setContent(email.html);
    await capture(page, info, "EmailJob");
  } finally {
    await page.close();
  }
}

async function confirmRecipient(page: Page, to: string) {
  await page.goto(sitesOrigin + "/app/settings/alerts");
  await page.getByLabel("Email address", { exact: true }).fill(to);
  await page.getByRole("button", { name: "Add email address" }).click();
  await expect(page.getByRole("status")).toContainText("Confirmation email queued.");
  const invite = await emailWith(to, "Confirm your Mettles alerts");
  const href = invite.text.split("\n").find(line => line.startsWith("Confirm alerts: "))?.slice("Confirm alerts: ".length);
  expect(href).toBeTruthy();
  await page.goto(href!);
  await page.getByRole("button", { name: "Confirm alerts", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Email alerts confirmed");
}

async function newPing(page: Page) {
  const command = page.locator(".job-command code");
  await expect(command).toHaveText(/curl -fsS http:\/\/localhost:4418\/ping\/[A-Za-z0-9_-]{43}$/u);
  return (await command.innerText()).slice("curl -fsS ".length);
}

test("connects a site job, records pings, alerts once, rotates the address, pauses, edits and deletes", async ({ page, request, browser }, info) => {
  test.setTimeout(75_000);
  const account = await sitesAccount(page, info.project.name === "phone" ? "192.0.2.171" : "192.0.2.172");
  await payForSites(page, "Solo");
  const recipient = `job-${randomUUID().slice(0, 9)}@alerts.example`;
  await confirmRecipient(page, recipient);
  await page.goto(sitesOrigin + "/app/sites/add");
  await reviewSites(page, "alpha.example");
  await page.getByRole("button", { name: "Watch 1 site" }).click();
  await expect(page).toHaveURL(sitesOrigin + "/app/sites");
  const site = sitesOrigin + "/app/sites/alpha.example";
  await page.goto(site);
  await page.getByRole("link", { name: "Add a job" }).click();
  await expect(page.getByRole("heading", { name: "Connect a backup or script" })).toBeVisible();
  await expect(page.getByLabel("Site (optional)").locator("option:checked")).toHaveText("alpha.example");
  await page.getByLabel("Name", { exact: true }).fill(jobName);
  await page.getByLabel("Name", { exact: true }).focus();
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Site (optional)")).toBeFocused();
  await expect(page.getByLabel("Site (optional)")).toHaveCSS("outline-style", "solid");
  await page.getByLabel("Site (optional)").blur();
  await capture(page, info, "AddJob");
  await page.getByRole("button", { name: "Save job" }).click();
  const first = await newPing(page);
  const firstKey = new URL(first).pathname.split("/").at(-1)!;
  await page.getByRole("link", { name: "Open this job" }).click();
  await expect(page).toHaveURL(/\/app\/jobs\/[0-9a-f-]+$/u);
  const detail = page.url();
  const id = detail.split("/").at(-1)!;
  await expect(page.getByRole("heading", { name: "Waiting for the first check-in" })).toBeVisible();
  await expect(page.locator(".job-private code")).toContainText(firstKey.slice(0, 8) + "…");
  expect(await page.content()).not.toContain(firstKey);
  await page.reload();
  expect(await page.content()).not.toContain(firstKey);

  const sql = postgres(process.env.TEST_DATABASE_URL!, { max: 1 });
  try {
    const [space] = await sql`select workspaces.id from workspaces join users on users.id = workspaces.owner_id where users.email = ${account}`;
    const prefix = `performance-${id}-`;
    const inserted = await sql`insert into jobs (workspace_id, name, schedule, grace, key_digest, key_start, created_at, scheduled_zone)
      select ${space!.id}, ${prefix} || item, '{"frequency":"daily","time":"02:00","weekday":1,"monthDay":1}'::jsonb,
      30, ${prefix} || item, 'fixture', now(), 'UTC' from generate_series(1, 1000) as item`;
    expect(inserted.count).toBe(1000);
    try {
      const unknown = first.slice(0, -1) + (first.endsWith("X") ? "Y" : "X");
      expect((await request.get(unknown)).status()).toBe(404);
      const [untouched] = await sql`select last_check_in_at, rate_count from jobs where id = ${id}`;
      expect(untouched).toMatchObject({ last_check_in_at: null, rate_count: 0 });
      for (const method of ["GET", "HEAD", "POST"]) {
        const started = performance.now();
        const response = await request.fetch(first, { method });
        const elapsed = performance.now() - started;
        expect(response.status()).toBe(200);
        expect(await response.text()).toBe(method === "HEAD" ? "" : "ok");
        expect(response.headers()["cache-control"]).toBe("no-store");
        expect(elapsed, `${method} ping duration with 1,000 other jobs`).toBeLessThan(200);
        console.log(`${info.project.name} ${method} job ping with 1,001 jobs: ${Math.round(elapsed)} ms`);
      }
    } finally {
      await sql`delete from jobs where workspace_id = ${space!.id} and name like ${prefix + "%"}`;
    }
    await tick(request);
    expect((await messages(recipient)).map(email => email.subject)).toEqual(["Confirm your Mettles alerts"]);

    await sql`update jobs set next_due_at = now() - interval '31 minutes', last_check_in_at = now() - interval '1 day' where id = ${id}`;
    await sql`insert into check_ins (job_id, workspace_id, due_at, checked_at, recorded_at)
      select jobs.id, jobs.workspace_id, due_at, due_at + interval '4 minutes', due_at + interval '4 minutes'
      from jobs cross join lateral (
        select jobs.next_due_at - day * interval '1 day' as due_at from generate_series(1, 13) as day
      ) as previous where jobs.id = ${id}`;
    await tick(request);
    const alert = await emailWith(recipient, `Urgent: ${jobName}`);
    await tick(request);
    expect((await messages(recipient)).filter(email => email.subject === alert.subject)).toHaveLength(1);
    expect(alert.text).toContain("It was due");
    expect(alert.text).toContain("Open this job");
    expect(alert.text).not.toContain(firstKey);
    await captureEmail(browser, info, alert);
    await page.goto(root);
    await expect(page.getByRole("heading", { name: `${jobName} didn’t check in`, exact: true }).first()).toBeVisible();
    const table = page.getByRole("table", { name: "All jobs" });
    await expect(table.getByRole("img", { name: /Last 14 runs.*On time.*Missed/u })).toBeVisible();
    expect(await table.locator(".job-strip > span").count()).toBe(14);
    await capture(page, info, "Jobs");

    await page.goto(site);
    await expect(page.getByRole("heading", { name: `${jobName} didn’t check in` })).toBeVisible();
    await expect(page.getByText("1 job overdue", { exact: true })).toBeVisible();
    await capture(page, info, "SiteMill");
    await page.goto(sitesOrigin + "/app");
    await expect(page.getByRole("link", { name: new RegExp(jobName, "u") })).toBeVisible();

    await page.goto(detail);
    await expect(page.getByRole("heading", { name: "Start with the server" })).toBeVisible();
    await expect(page.getByRole("table", { name: "Check-ins" }).getByText("Missed", { exact: true })).toBeVisible();
    await capture(page, info, "JobDetail");
    await page.getByRole("button", { name: "Change address" }).click();
    const replacement = await newPing(page);
    expect(replacement).not.toEqual(first);
    expect((await request.get(first)).status()).toBe(404);
    expect((await request.post(replacement)).status()).toBe(200);
    await tick(request);
    const fixed = await emailWith(recipient, `Fixed: ${jobName}`);
    expect(fixed.text).toContain("checked in again.");
    await tick(request);
    expect((await messages(recipient)).filter(email => email.subject === fixed.subject)).toHaveLength(1);
    await page.reload();
    await expect(page.getByRole("heading", { name: "Start with the server" })).toHaveCount(0);
    expect(await page.content()).not.toContain(new URL(replacement).pathname.split("/").at(-1)!);

    await page.getByRole("button", { name: "Pause alerts", exact: true }).click();
    await expect(page.getByRole("status")).toHaveText("Alerts paused. Check-ins are still recorded.");
    await sql`update jobs set next_due_at = now() - interval '31 minutes' where id = ${id}`;
    await tick(request);
    expect((await messages(recipient)).filter(email => email.subject === alert.subject)).toHaveLength(1);
    expect((await request.post(replacement)).status()).toBe(200);
    await tick(request);
    expect((await messages(recipient)).filter(email => email.subject === fixed.subject)).toHaveLength(1);
    await page.getByRole("link", { name: "Edit job" }).click();
    await capture(page, info, "EditJob");
    await page.getByLabel("Name", { exact: true }).fill("Millstreet backup");
    await page.getByLabel("Runs", { exact: true }).selectOption("monthly");
    await page.getByLabel("Day of the month").fill("31");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByRole("heading", { name: "Millstreet backup", exact: true })).toBeVisible();
    await expect(page.getByText("Day 31 of each month, 2:00 AM", { exact: true })).toBeVisible();
    await page.getByRole("link", { name: "Edit job" }).click();
    await page.getByText("Delete this job", { exact: true }).click();
    await page.getByRole("button", { name: "Delete job" }).click();
    await expect(page.getByRole("status")).toHaveText("Job deleted.");
    expect((await request.get(replacement)).status()).toBe(404);
    const response = await page.goto(detail);
    expect(response?.status()).toBe(404);
    await capture(page, info, "States2");
  } finally {
    await sql.end();
  }
});

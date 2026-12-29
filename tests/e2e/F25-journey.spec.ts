import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import postgres from "postgres";
import {
  addForm, addJob, alphaSite, enableEmail,
  expectFormArrivals, messages, setFixture, tick,
} from "../setup/acceptance-journey";
import { payForSites, reviewSites, sitesAccount, sitesOrigin } from "../setup/sites-browser";

const domains = ["alpha.example", "beta.example", "gamma.example", "northpine.example", "www.northpine.example"];
const jobName = "Customer journey backup";
const formNotice = "Urgent: alpha.example form leads aren’t arriving";
const healthy = ["/redirect-watch/normal", "/availability-watch/normal", "/certificate-watch/normal", "/links-watch/normal", "/security/normal"];
const setup = ["/mx/normal", ...healthy, "/proof/reset", "/forms-fixture/reset"];
const reset = ["/mx/default", ...healthy, "/security/default", "/proof/reset", "/forms-fixture/reset"];

test("follows one customer from a free check through eight Watch alerts, recovery, report, cancellation and deletion", async ({ page, request, browser }, info) => {
  test.setTimeout(120_000);
  const visitor = info.project.name === "phone" ? "192.0.2.245" : "192.0.2.246";
  const inbox = `journey-${randomUUID().slice(0, 10)}@alerts.example`;
  const sql = postgres(process.env.TEST_DATABASE_URL!, { max: 1 });
  try {
    for (const path of setup) await setFixture(request, path);
    const { email, workspace, form, job } = await test.step("Run a free check, pay for Agency and configure five sites", async () => {
      await page.setExtraHTTPHeaders({ "x-forwarded-for": visitor });
      await page.goto(sitesOrigin);
      await page.getByRole("textbox", { name: "Your domain" }).fill("alpha.example");
      await page.getByRole("button", { name: "Run free checks" }).click();
      await expect(page).toHaveURL(/\/r\/[a-z0-9._-]+$/iu);
      const results = page.getByRole("navigation", { name: "Check results" });
      for (const label of ["Mail", "Domain", "Links", "Security"]) await expect(results.getByRole("link", { name: new RegExp(label, "u") })).toBeVisible();
      await expect(page.getByRole("heading", { level: 1 })).not.toContainText("Checking");

      const email = await sitesAccount(page, visitor);
      await payForSites(page, "Agency");
      await enableEmail(page, inbox);
      await page.goto(sitesOrigin + "/app/sites/add");
      await reviewSites(page, domains.join("\n"));
      await page.getByRole("button", { name: "Watch 5 sites", exact: true }).click();
      await expect(page).toHaveURL(sitesOrigin + "/app/sites");
      for (const domain of domains) await expect(page.getByRole("link", { name: domain, exact: true })).toBeVisible();
      const [workspace] = await sql`select workspaces.id from workspaces join users on users.id = workspaces.owner_id where users.email = ${email}`;
      expect(workspace?.id).toBeTruthy();
      await tick(request);
      await page.goto(alphaSite);
      await page.getByRole("link", { name: "Add a page", exact: true }).click();
      await page.getByLabel("Page address").fill("/hub");
      await page.getByLabel("Links to skip (optional)").fill("/skipped");
      await page.getByRole("button", { name: "Start checking" }).click();
      await expect(page.getByRole("heading", { name: "4 links found" })).toBeVisible();
      const form = await addForm(page, request);
      const job = await addJob(page, request, jobName);
      await tick(request);
      expect((await messages(inbox)).map(mail => mail.subject)).toEqual(["Confirm your Mettles alerts"]);
      return { email, workspace: workspace!.id as string, form, job };
    });

    const dueMonitors = () => sql`update monitors set next_at = now() from sites
      where monitors.workspace_id = ${workspace} and sites.workspace_id = ${workspace} and monitors.site_id = sites.id
      and ((sites.domain = 'alpha.example' and monitors.kind in ('records', 'links', 'security'))
        or (sites.domain = 'beta.example' and monitors.kind in ('web', 'certificate'))
        or (sites.domain = 'gamma.example' and monitors.kind = 'web'))`;
    await test.step("Break mail, a redirect, availability, a certificate, a link, security headers, a form and a job", async () => {
      for (const path of ["/mx/changed", "/redirect-watch/changed", "/availability-watch/down", "/certificate-watch/wrong",
        "/links-watch/one-broken", "/security/weakened", "/forms-fixture/reject"]) {
        await setFixture(request, path);
      }
      await dueMonitors();
      await sql`update forms set next_at = now() where workspace_id = ${workspace} and id = ${form.id}`;
      await tick(request);
      expect((await messages(inbox)).map(mail => mail.subject)).toEqual(["Confirm your Mettles alerts"]);
      await page.goto(form.url);
      await expect(page.getByText("A test lead has arrived.", { exact: true })).toBeVisible();
      await expect(page.getByRole("cell", { name: "The site didn’t accept the test lead.", exact: true })).toBeVisible();
      await sql`update baselines set candidate_at = now() - interval '5 minutes'
        where workspace_id = ${workspace} and candidate_at is not null`;
      await sql`update link_results set candidate_at = now() - interval '10 minutes'
        where workspace_id = ${workspace} and candidate_at is not null`;
      const retries = await sql`update forms set next_at = now() where workspace_id = ${workspace} and id = ${form.id} and next_attempt = 2`;
      expect(retries.count).toBe(1);
      await sql`update jobs set next_due_at = now() - interval '31 minutes',
        last_check_in_at = now() - interval '1 day' where workspace_id = ${workspace} and id = ${job.id}`;
      await dueMonitors();
      await tick(request);
      await tick(request);

      const emails = (await messages(inbox)).filter(mail => mail.subject !== "Confirm your Mettles alerts");
      expect(emails.map(mail => mail.subject).sort()).toEqual([
        "Fix this week: alpha.example", "Fix this week: alpha.example", "Urgent: alpha.example",
        formNotice, "Urgent: beta.example", "Urgent: beta.example", "Urgent: gamma.example", `Urgent: ${jobName}`,
      ].sort());
      for (const text of ["Now: 10 gamma.example", "https://alpha.example/", "Download the menu", "security headers",
        "The certificate needs attention", "HTTP 503", "The site rejected at least one submission", "Open this job"]) {
        expect(emails.some(mail => mail.text.includes(text)), text).toBe(true);
      }
      const preview = await browser.newPage({ viewport: { width: info.project.name === "phone" ? 390 : 1280, height: 840 } });
      try {
        for (const [name, subject] of [["FormAlert", formNotice], ["JobAlert", `Urgent: ${jobName}`]]) {
          const message = emails.find(mail => mail.subject === subject)!;
          await preview.setContent(message.html);
          await expect(preview.getByRole("link", { name: "Stop these alerts", exact: true })).toBeVisible();
          if (process.env.METTLES_F25_CAPTURE === "1") {
            await preview.screenshot({ path: info.outputPath(`${name}-${info.project.name}.png`), fullPage: true, scale: "css" });
          }
        }
      } finally {
        await preview.close();
      }
      await page.goto(sitesOrigin + "/app");
      await expect(page.getByRole("heading", { name: "Do these now" })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Fix these this week" })).toBeVisible();
      await page.goto(form.url);
      await expect(page.getByText("Neither of the two test leads sent to the form at /forms/basic arrived.", { exact: false })).toBeVisible();
    });

    await test.step("Restore all eight fixture signals and confirm recovery", async () => {
      for (const path of ["/mx/normal", ...healthy, "/forms-fixture/deliver"]) {
        await setFixture(request, path);
      }
      expect((await request.post(job.ping)).status()).toBe(200);
      await page.goto(form.url);
      await sql`update forms set last_manual_at = now() - interval '61 seconds' where workspace_id = ${workspace} and id = ${form.id}`;
      await page.getByRole("button", { name: "I fixed it, send a test", exact: true }).click();
      await expect(page).toHaveURL(form.url + "?message=waiting");
      await expectFormArrivals(page, 2);
      await dueMonitors();
      await tick(request);
      await page.goto(sitesOrigin + "/app");
      await expect(page.getByRole("heading", { name: "Nothing needs you right now" })).toBeVisible();
      expect(await sql`select id from issues where workspace_id = ${workspace} and closed_at is null`).toHaveLength(0);
      expect((await messages(inbox)).filter(mail => mail.subject === `Fixed: ${jobName}`)).toHaveLength(1);
      expect((await messages(inbox)).filter(mail => mail.subject === "Fixed: alpha.example form leads are arriving")).toHaveLength(1);
    });

    await test.step("Share the one-site report, cancel and delete the account", async () => {
      await page.goto(alphaSite);
      await page.getByRole("link", { name: "Create client report", exact: true }).click();
      await page.getByRole("button", { name: "Create link", exact: true }).click();
      const link = page.getByRole("link", { name: "View report for alpha.example", exact: true });
      await expect(link).toBeVisible();
      const report = new URL((await link.getAttribute("href"))!, sitesOrigin).href;
      const client = await browser.newPage();
      try {
        expect((await client.goto(report))?.status()).toBe(200);
        await expect(client.getByRole("heading", { name: "alpha.example has no open issues" })).toBeVisible();
        await expect(client.locator("main")).not.toContainText("beta.example");
      } finally {
        await client.close();
      }
      await page.goto(sitesOrigin + "/app/settings/billing");
      await page.getByRole("button", { name: "Cancel plan", exact: true }).click();
      await expect(page.getByText("Cancellation is scheduled.")).toBeVisible();
      await expect(page.getByText(/^Watching continues until/u)).toBeVisible();

      await page.goto(sitesOrigin + "/app/settings/account");
      await page.locator(".account-delete summary").click();
      await page.getByLabel("Type your email", { exact: true }).fill(email);
      await page.getByRole("button", { name: "Delete account now", exact: true }).click();
      await expect(page.getByRole("status")).toHaveText("Account deleted.");
      await tick(request);
      expect(await sql`select id from users where email = ${email}`).toHaveLength(0);
      expect(await sql`select id from monitors where workspace_id = ${workspace}`).toHaveLength(0);
      expect((await request.get(job.ping)).status()).toBe(404);
      expect((await request.get(report)).status()).toBe(404);
    });
  } finally {
    await sql.end();
    for (const path of reset) await setFixture(request, path);
  }
});

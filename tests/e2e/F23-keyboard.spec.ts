import { randomUUID } from "node:crypto";
import { expect, test, type Locator, type Page } from "@playwright/test";
import postgres from "postgres";
import { fixtureControl, qualityMail, qualityTick } from "../setup/quality-fixture";
import { sitesOrigin } from "../setup/sites-browser";

async function tabTo(page: Page, target: Locator) {
  await expect(target).toBeVisible();
  for (let index = 0; index < 80; index += 1) {
    if (await target.evaluate(node => document.activeElement === node)) break;
    await page.keyboard.press("Tab");
  }
  await expect(target).toBeFocused();
  await expect(target).toHaveCSS("outline-style", "solid");
}

async function type(page: Page, target: Locator, value: string) {
  await tabTo(page, target);
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.insertText(value);
}

async function enter(page: Page, target: Locator) {
  await tabTo(page, target);
  await page.keyboard.press("Enter");
}

test("uses visible keyboard focus throughout the five main journeys", async ({ page, request }, info) => {
  test.setTimeout(90_000);
  await page.setExtraHTTPHeaders({ "x-forwarded-for": info.project.name === "phone" ? "192.0.2.223" : "192.0.2.224" });
  await page.goto(sitesOrigin + "/");
  const domainInput = page.getByLabel("Your domain", { exact: true });
  await type(page, domainInput, "northpine");
  await enter(page, page.getByRole("button", { name: "Run free checks", exact: true }));
  await expect(page.locator("#check").getByRole("alert")).toContainText("northpine doesn't look like a domain");
  await expect(domainInput).toBeFocused();
  await type(page, domainInput, "alpha.example");
  await enter(page, page.getByRole("button", { name: "Run free checks", exact: true }));
  await expect(page).toHaveURL(/\/r\/[A-Za-z0-9_.-]+$/u);
  await qualityTick(request);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/things? to fix|Nothing needs you/u);
  const mail = page.getByRole("navigation", { name: "Check results" }).getByRole("link", { name: /Mail/u });
  await enter(page, mail);
  await expect(page).toHaveURL(/\/mail$/u);

  const email = `keyboard-${randomUUID().slice(0, 8)}@example.test`;
  const password = "keyboard fixture password";
  await page.goto(sitesOrigin + "/signup");
  await type(page, page.getByLabel("Work email", { exact: true }), email);
  await type(page, page.getByLabel("Password", { exact: true }), password);
  await enter(page, page.getByRole("button", { name: "Create account", exact: true }));
  await expect(page.getByRole("heading", { name: "Check your inbox" })).toBeVisible();
  await page.goto(await qualityMail(email, "Confirm your email"));
  await enter(page, page.getByRole("button", { name: "Confirm my email", exact: true }));
  await expect(page).toHaveURL(sitesOrigin + "/signin");
  await type(page, page.getByLabel("Email", { exact: true }), email);
  await type(page, page.getByLabel("Password", { exact: true }), password);
  await enter(page, page.getByRole("button", { name: "Sign in", exact: true }));
  await expect(page).toHaveURL(sitesOrigin + "/app");
  await enter(page, page.getByRole("link", { name: "Choose a plan", exact: true }));
  await enter(page, page.getByRole("button", { name: "Choose Solo", exact: true }));
  await enter(page, page.getByRole("button", { name: "Confirm fake payment", exact: true }));
  await expect(page.getByRole("heading", { name: "You're on the Solo plan" })).toBeVisible();

  await fixtureControl(request, "/mx/normal");
  await fixtureControl(request, "/dmarc/present");
  await enter(page, page.getByRole("link", { name: "Add your sites", exact: true }));
  await type(page, page.getByLabel("Domains", { exact: true }), "alpha.example");
  await enter(page, page.getByRole("button", { name: "Review sites", exact: true }));
  const preview = page.getByRole("heading", { name: "1 ready, 0 to correct" });
  await expect(preview).toBeFocused();
  await enter(page, page.getByRole("button", { name: "Watch 1 site", exact: true }));
  await expect(page).toHaveURL(sitesOrigin + "/app/sites");
  await qualityTick(request);

  const sql = postgres(process.env.TEST_DATABASE_URL!, { max: 1 });
  try {
    const [workspace] = await sql`select workspaces.id, sites.id as site from workspaces
      join users on users.id = workspaces.owner_id join sites on sites.workspace_id = workspaces.id
      where users.email = ${email} and sites.domain = 'alpha.example'`;
    const due = () => sql`update monitors set next_at = now() where site_id = ${workspace!.site} and kind = 'records'`;
    await fixtureControl(request, "/mx/changed");
    await due();
    await qualityTick(request);
    expect((await sql`update baselines set candidate_at = now() - interval '4 minutes'
      where workspace_id = ${workspace!.id} and signal = 'mx' and candidate_at is not null`).count).toBe(1);
    await due();
    await qualityTick(request);
    await page.goto(sitesOrigin + "/app");
    await enter(page, page.getByRole("link", { name: /Incoming mail goes to a different server.*alpha\.example/u }));
    await expect(page.getByRole("heading", { name: "Incoming mail goes to a different server", exact: true })).toBeVisible();
    await fixtureControl(request, "/mx/normal");
    await enter(page, page.getByRole("button", { name: "I fixed it, check now", exact: true }));
    await expect(page.getByText("Mail is back to normal", { exact: true })).toBeVisible();
    await expect(page.getByRole("status")).toHaveText("The issue is fixed.");

    await enter(page, page.getByRole("link", { name: "Add a job", exact: true }));
    await type(page, page.getByLabel("Name", { exact: true }), "Nightly backup");
    await enter(page, page.getByRole("button", { name: "Save job", exact: true }));
    await expect(page.getByRole("link", { name: "Open this job", exact: true })).toBeVisible();
    await enter(page, page.getByRole("link", { name: "Open this job", exact: true }));
    await expect(page.getByRole("heading", { name: "Nightly backup", exact: true })).toBeVisible();
  } finally {
    await sql.end();
    await fixtureControl(request, "/mx/default");
    await fixtureControl(request, "/dmarc/missing");
  }
});

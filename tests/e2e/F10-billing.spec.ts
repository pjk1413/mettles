import { randomUUID } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type APIRequestContext, type Page, type Request, type TestInfo } from "@playwright/test";
import postgres from "postgres";
import { paymentEmail } from "../../packages/core/src/outbox";

const enabled = "http://localhost:4418";
const closed = "http://localhost:4410";
const password = "a test billing password";
const billingPath = "/app/settings/billing";

async function account(page: Page, visitor: string) {
  const email = `${randomUUID().slice(0, 12)}@agency.example`;
  await page.setExtraHTTPHeaders({ "x-forwarded-for": visitor });
  await page.goto(enabled + "/signup");
  await page.getByLabel("Work email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(enabled + "/signup/sent");

  const directory = process.env.METTLES_E2E_MAIL!;
  let link: string | undefined;
  await expect.poll(async () => {
    for (const file of await readdir(directory)) {
      if (!file.endsWith(".json")) continue;
      const message = JSON.parse(await readFile(join(directory, file), "utf8"));
      if (message.to === email && message.subject === "Confirm your email") link = message.text.match(/https?:\/\/[^\s]+/u)?.[0];
    }
    return Boolean(link);
  }).toBe(true);
  await page.goto(link!);
  await page.getByRole("button", { name: "Confirm my email" }).click();
  await expect(page).toHaveURL(enabled + "/signin");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(enabled + "/app");
  return email;
}

async function evidence(page: Page, info: TestInfo, name: string) {
  if (process.env.METTLES_F10_CAPTURE === "1") {
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: info.outputPath(`${name}-${info.project.name}.png`), fullPage: true, scale: "css" });
  }
}

async function replay(api: APIRequestContext, request: Request, origin: string, path: string) {
  const headers = await request.allHeaders();
  return api.post(origin + path, { data: request.postDataBuffer()!, maxRedirects: 0, headers: {
    origin, "accept": "text/x-component", "content-type": headers["content-type"]!,
    "next-action": headers["next-action"]!, "next-router-state-tree": headers["next-router-state-tree"]!,
  } });
}

test("checks out, waits for confirmation, shows usage and receipts, and cancels through the paid month", async ({ page, context }, info) => {
  const email = await account(page, info.project.name === "phone" ? "192.0.2.101" : "192.0.2.102");
  await page.getByRole("link", { name: "Choose a plan" }).click();
  await expect(page.getByRole("heading", { name: "How many sites do you look after?" })).toBeVisible();
  await evidence(page, info, "Plan");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "mettles" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Choose Solo" })).toBeFocused();
  await expect(page.getByRole("button", { name: "Choose Solo" })).toHaveCSS("outline-style", "solid");
  await page.getByRole("button", { name: "Choose Agency" }).click();
  await expect(page.getByRole("heading", { name: "Fake checkout" })).toBeVisible();
  const checkout = page.url();

  const done = await context.newPage();
  await done.goto(enabled + "/plan/done?plan=agency&payment=paid");
  await expect(done.getByRole("heading", { name: "Confirming your payment" })).toBeVisible();
  await expect(done.getByText("Payment received")).toHaveCount(0);

  // A browser-supplied plan cannot override the plan held by the payment provider.
  await page.locator("form").evaluate(form => {
    const other = document.createElement("input");
    other.type = "hidden";
    other.name = "plan";
    other.value = "solo";
    form.appendChild(other);
  });
  await page.getByRole("button", { name: "Confirm fake payment" }).click();
  await expect(done.getByText("Payment received", { exact: true })).toBeVisible();
  await expect(done.getByRole("heading", { name: "You're on the Agency plan" })).toBeVisible();
  await expect(page.getByText(email, { exact: false })).toBeVisible();
  await evidence(page, info, "PlanDone");
  await done.close();

  await page.goto(enabled + billingPath);
  await expect(page.getByRole("table", { name: "Workspace usage" }).getByRole("row", { name: /Sites.*0.*50/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Manage payment" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Switch to Solo", exact: true })).toBeVisible();
  await evidence(page, info, "Billing");
  await page.getByRole("link", { name: /Open on Stripe/ }).click();
  await expect(page.getByRole("heading", { name: "Fake receipt" })).toBeVisible();
  await expect(page.getByText("Agency · $49.00")).toBeVisible();
  const receipt = page.url();
  await page.getByRole("link", { name: "Back to Billing" }).click();
  await page.getByRole("button", { name: "Cancel plan" }).click();
  await expect(page.getByText("Cancellation is scheduled.")).toBeVisible();
  await expect(page.getByText(/^Watching continues until/)).toBeVisible();

  const other = await context.browser()!.newContext();
  try {
    const visitor = await other.newPage();
    await account(visitor, info.project.name === "phone" ? "192.0.2.103" : "192.0.2.104");
    expect((await visitor.goto(checkout))?.status()).toBe(404);
    expect((await visitor.goto(receipt))?.status()).toBe(404);
    await visitor.goto(enabled + billingPath);
    await expect(visitor.getByRole("table", { name: "Payments" })).toHaveCount(0);
  } finally {
    await other.close();
  }
});

test("paid signup off refuses the checkout request and never grants the chosen plan", async ({ page }, info) => {
  await account(page, info.project.name === "phone" ? "192.0.2.105" : "192.0.2.106");
  const path = "/plan";
  await page.goto(enabled + path);
  const submitted = page.waitForRequest(req => req.method() === "POST" && req.url() === enabled + path);
  await page.route(enabled + path, route => route.request().method() === "POST" ? route.abort() : route.continue());
  await page.getByRole("button", { name: "Choose Agency" }).click();
  const request = await submitted;
  const refused = await replay(page.request, request, closed, path);
  expect(refused.headers()["x-action-redirect"] ?? refused.headers().location).toMatch(/^\/notify/u);
  await page.goto(closed + path);
  await expect(page).toHaveURL(closed + "/notify");
  await page.goto(enabled + "/plan/done");
  await expect(page.getByRole("heading", { name: "Confirming your payment" })).toBeVisible();
  await page.goto(closed + billingPath);
  await expect(page.getByRole("heading", { name: "Check" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Manage payment" })).toHaveCount(0);
});

test("shows the grace period and paused billing messages from saved provider state", async ({ page, context }, info) => {
  const email = await account(page, info.project.name === "phone" ? "192.0.2.107" : "192.0.2.108");
  await page.goto(enabled + "/plan");
  await page.getByRole("button", { name: "Choose Agency" }).click();
  await page.getByRole("button", { name: "Confirm fake payment" }).click();
  await expect(page.getByText("Payment received", { exact: true })).toBeVisible();

  // The service tests drive signed payment failures. Set their saved state here to check both rendered dates quickly.
  const db = postgres(process.env.TEST_DATABASE_URL!, { max: 1 });
  try {
    const state = await db`update subscriptions set status = 'past_due', grace_until = now() + interval '3 days'
      from workspaces, users where subscriptions.workspace_id = workspaces.id
      and workspaces.owner_id = users.id and users.email = ${email} returning subscriptions.workspace_id`;
    expect(state).toHaveLength(1);
    await page.goto(enabled + billingPath);
    await expect(page.getByRole("heading", { name: "Your payment didn't go through" })).toBeVisible();
    await expect(page.getByText("Watching continues for 3 more days.", { exact: false })).toBeVisible();
    await evidence(page, info, "PaymentGrace");
    await page.goto(enabled + "/plan/done");
    await expect(page.getByRole("heading", { name: "Confirming your payment" })).toBeVisible();
    await expect(page.getByText("Payment received")).toHaveCount(0);

    await db`update subscriptions set grace_until = now() - interval '1 second' where workspace_id = ${state[0]!.workspace_id}`;
    await page.goto(enabled + billingPath);
    await expect(page.getByRole("heading", { name: "Watching is paused" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Update card" })).toBeVisible();
    await evidence(page, info, "PaymentPaused");
  } finally {
    await db.end();
  }

  if (process.env.METTLES_F10_CAPTURE === "1") {
    const message = await context.newPage();
    await message.setContent(paymentEmail("you@agency.example", enabled + billingPath, "Agency", "$49.00", "4242").html);
    await expect(message.getByRole("heading", { name: "Your payment didn't go through" })).toBeVisible();
    await evidence(message, info, "EmailPayment");
    await message.close();
  }
});

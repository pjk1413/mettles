import { randomUUID } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";

const paid = "http://localhost:4418";
const directory = process.env.METTLES_E2E_MAIL;
if (!directory) throw new Error("Playwright must provide a local fake mail directory.");
const password = "twelve letters or more";
const replacement = "a new test pass phrase";

type Mail = { to: string; subject: string; html: string; text: string };

async function delivered(to: string, subject: string, includes = ""): Promise<Mail> {
  const mailbox = directory!;
  let received: Mail | undefined;
  await expect.poll(async () => {
    const files = await readdir(mailbox).catch(() => [] as string[]);
    for (const file of files.filter(file => file.endsWith(".json"))) {
      const content = JSON.parse(await readFile(join(mailbox, file), "utf8")) as Mail;
      if (content.to === to && content.subject === subject && content.text.includes(includes)) {
        received = content;
        break;
      }
    }
    return Boolean(received);
  }).toBe(true);
  return received!;
}

function linkIn(email: Mail): string {
  const link = email.text.match(/https?:\/\/[^\s]+/u)?.[0];
  expect(link).toBeTruthy();
  expect(email.html).toContain(`href="${link}"`);
  expect(email.html).toContain("<h1 ");
  expect(email.html).toContain(email.subject);
  return link!;
}

async function logIn(page: Page, email: string, value: string): Promise<void> {
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(value);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

async function createConfirmedAccount(page: Page, visitor: string): Promise<string> {
  const email = `${randomUUID()}@example.test`;
  await page.setExtraHTTPHeaders({ "x-forwarded-for": visitor });
  await page.goto(paid + "/signup");
  await page.getByLabel("Work email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(paid + "/signup/sent");
  await page.goto(linkIn(await delivered(email, "Confirm your email")));
  await page.getByRole("button", { name: "Confirm my email" }).click();
  await expect(page).toHaveURL(paid + "/signin");
  return email;
}

test("signup, verify, sign in, reset and sign out using fake email", async ({ page, browser, context }, info) => {
  const email = `${randomUUID()}@example.test`;
  const visitor = info.project.name === "phone" ? "192.0.2.84" : "192.0.2.85";
  await page.setExtraHTTPHeaders({ "x-forwarded-for": visitor });
  await page.goto(paid + "/signup");
  await expect(page.getByRole("heading", { name: "Create your account" })).toBeVisible();
  await page.getByLabel("Work email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill("short");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText("Use at least 12 characters.")).toBeVisible();
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(paid + "/signup/sent");
  await expect(page.getByRole("heading", { name: "Check your inbox" })).toBeVisible();
  const confirm = linkIn(await delivered(email, "Confirm your email", "Confirm my email"));
  const linkPage = await context.newPage();
  const visited = await linkPage.goto(confirm);
  expect(visited?.headers()["referrer-policy"]).toBe("no-referrer");
  await expect(linkPage.getByRole("button", { name: "Confirm my email" })).toBeVisible();
  await page.goto(paid + "/app");
  await expect(page).toHaveURL(paid + "/signin?next=%2Fapp");
  await logIn(page, email, password);
  await expect(page.getByRole("main").getByRole("alert")).toHaveText("Check your email and password.");
  await linkPage.getByRole("button", { name: "Confirm my email" }).click();
  await expect(linkPage).toHaveURL(paid + "/signin");
  await linkPage.goto(confirm);
  await expect(linkPage.getByRole("heading", { name: "This link has expired" })).toBeVisible();
  await expect(linkPage.getByRole("link", { name: "Send a new link" })).toHaveAttribute("href", "/signup/resend");
  await linkPage.close();

  await logIn(page, email, password);
  await expect(page).toHaveURL(paid + "/app");
  const old = (await context.cookies(paid)).find(cookie => cookie.name === "mettles_session");
  expect(old).toMatchObject({ value: expect.stringMatching(/^[\w-]{43}$/u), httpOnly: true, sameSite: "Lax", path: "/" });
  expect(old!.expires - Date.now() / 1000).toBeGreaterThan(29 * 86_400);
  await page.goto(paid + "/signin");
  await page.getByRole("link", { name: "Forgot your password?" }).click();
  await expect(page.getByRole("heading", { name: "Reset your password" })).toBeVisible();
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page).toHaveURL(paid + "/forgot/sent");
  await expect(page.getByRole("heading", { name: "A link is on its way" })).toBeVisible();
  const reset = linkIn(await delivered(email, "Choose a new password", "Choose a password"));
  await page.goto(reset);
  await expect(page.getByRole("heading", { name: "Choose a new password" })).toBeVisible();
  expect((await page.request.get(paid + "/app")).url()).toBe(paid + "/app");
  await page.getByLabel("New password").fill(replacement);
  await page.getByLabel("Type it again").fill(replacement);
  await page.getByRole("button", { name: "Save and sign in" }).click();
  await expect(page).toHaveURL(paid + "/app");

  const copiedCookie = await browser.newContext();
  try {
    await copiedCookie.addCookies([old!]);
    const replay = await copiedCookie.newPage();
    await replay.goto(paid + "/app");
    await expect(replay).toHaveURL(paid + "/signin?next=%2Fapp");
  } finally {
    await copiedCookie.close();
  }
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page).toHaveURL(paid + "/signin");
  await page.goto(reset);
  await expect(page.getByRole("heading", { name: "This link has expired" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Send a new link" })).toHaveAttribute("href", "/forgot");
});

test("signup is closed by default while an existing account can still sign in", async ({ page }, info) => {
  const email = await createConfirmedAccount(page, info.project.name === "phone" ? "192.0.2.86" : "192.0.2.87");
  await page.goto("/signup");
  await expect(page).toHaveURL("/notify");
  await page.goto("/signin");
  await logIn(page, email, password);
  await expect(page).toHaveURL("/app");
});

test("a foreign Origin and a missing Origin cannot create a session", async ({ page, context }, info) => {
  const email = await createConfirmedAccount(page, info.project.name === "phone" ? "192.0.2.90" : "192.0.2.91");
  const path = paid + "/signin";
  await page.route(path, route => route.request().method() === "POST" ? route.abort() : route.continue());
  const outgoing = page.waitForRequest(request => request.url() === path && request.method() === "POST");
  await logIn(page, email, password);
  const request = await outgoing;
  const headers = await request.allHeaders();
  const data = request.postDataBuffer();
  expect(data).not.toBeNull();
  const submit = (origin?: string) => page.request.post(path, {
    data: data!,
    headers: {
      "content-type": headers["content-type"]!,
      "next-action": headers["next-action"]!,
      "next-router-state-tree": headers["next-router-state-tree"]!,
      "accept": "text/x-component",
      ...(origin ? { origin } : {}),
    },
    maxRedirects: 0,
  });
  for (const origin of ["http://localhost:4419", undefined]) {
    const response = await submit(origin);
    expect(response.headers()["set-cookie"] ?? "").not.toContain("mettles_session=");
    expect((await context.cookies(paid)).some(cookie => cookie.name === "mettles_session")).toBe(false);
    expect((await page.request.get(paid + "/app")).url()).toBe(paid + "/signin?next=%2Fapp");
  }
  const allowed = await submit(paid);
  expect(allowed.headers()["set-cookie"]).toContain("mettles_session=");
  expect((await page.request.get(paid + "/app")).url()).toBe(paid + "/app");
});

test("forms do not reveal account existence through messages or quick responses", async ({ page }, info) => {
  const suffix = randomUUID();
  const known = await createConfirmedAccount(page, info.project.name === "phone" ? "192.0.2.88" : "192.0.2.89");
  await page.goto(paid + "/signin");
  await logIn(page, known, password);
  await expect(page).toHaveURL(paid + "/app");
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page).toHaveURL(paid + "/signin");

  for (const [path, finish, emailLabel, button] of [
    ["/signup", "/signup/sent", "Work email", "Create account"],
    ["/forgot", "/forgot/sent", "Email", "Send reset link"],
    ["/signin", "/signin", "Email", "Sign in"],
  ] as const) {
    const timings: number[] = [];
    const responses: string[] = [];
    for (const email of [known, `${suffix}-${path.slice(1)}@example.test`]) {
      await page.goto(paid + path);
      await page.getByLabel(emailLabel, { exact: true }).fill(email);
      if (path !== "/forgot") await page.getByLabel("Password", { exact: true }).fill(path === "/signin" ? replacement : password);
      const started = performance.now();
      await page.getByRole("button", { name: button, exact: true }).click();
      if (path === "/signin") await expect(page.getByRole("main").getByRole("alert")).toHaveText("Check your email and password.");
      else await expect(page).toHaveURL(paid + finish);
      timings.push(performance.now() - started);
      const response = path === "/signin" ? page.getByRole("main").getByRole("alert") : page.locator(".auth-content");
      responses.push((await response.innerText()).replace(email, "<address>"));
    }
    expect(responses[0], path).toBe(responses[1]);
    expect(Math.min(...timings), path).toBeGreaterThan(650);
    expect(Math.max(...timings) - Math.min(...timings), path).toBeLessThan(500);
  }
});

test("support form delivers an email with the message as text", async ({ page }) => {
  const email = `${randomUUID()}@example.test`;
  const message = "A fake support message includes <img src=x onerror=alert(1)>.";
  await page.goto("/support");
  await page.getByLabel("Your email").fill(email);
  await page.getByLabel("What's happening?").fill(message);
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByRole("status")).toBeVisible();
  const received = await delivered("support-fixture@example.test", "Mettles support message", email);
  expect(received.text).toContain(message);
  expect(received.html).toContain("&lt;img");
  expect(received.html).not.toContain("<img");
});

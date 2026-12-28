import { expect, test } from "@playwright/test";
import postgres from "postgres";

test("public navigation, paid buttons and fonts stay on the site", async ({ page, baseURL }) => {
  const requested: string[] = [];
  page.on("request", (request) => requested.push(request.url()));
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("The right tool for whatever breaks on a website");
  await page.keyboard.press("Tab");
  const firstLink = page.getByRole("link", { name: "mettles" });
  await expect(firstLink).toBeFocused();
  await expect(firstLink).toHaveCSS("outline-style", "solid");
  await expect(page.getByRole("img", { name: /workshop wall/ })).toBeVisible();

  const main = page.getByRole("navigation", { name: "Main", exact: true });
  await main.getByRole("link", { name: "Watch" }).click();
  await expect(page).toHaveURL("/watch");
  await expect(page.getByRole("table", { name: "Watch check frequency" })).toBeVisible();
  await main.getByRole("link", { name: "Pricing" }).click();
  await expect(page).toHaveURL("/pricing");
  await expect(page.getByRole("table", { name: "Compare plans" })).toBeVisible();

  for (const path of ["/", "/pricing"]) {
    await page.goto(path);
    const buttons = page.getByRole("link", { name: "Tell me when it opens" });
    await expect(buttons).toHaveCount(2);
    for (const button of await buttons.all()) await expect(button).toHaveAttribute("href", "/notify");
  }
  await page.getByRole("link", { name: "Tell me when it opens" }).first().click();
  await expect(page).toHaveURL("/notify");

  const footer = page.getByRole("navigation", { name: "Footer", exact: true });
  for (const [name, path, heading] of [
    ["Support", "/support", "How can we help?"],
    ["Privacy", "/privacy", "Privacy policy"],
    ["Terms", "/terms", "Terms of service"],
  ] as const) {
    await footer.getByRole("link", { name }).click();
    await expect(page).toHaveURL(path);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(heading);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
  }
  await expect(page.getByText("[LEGAL WORDING]").first()).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  expect(requested.some((url) => /\.woff2?(\?|$)/.test(url))).toBe(true);
  expect(requested.filter((url) => new URL(url).origin !== baseURL)).toEqual([]);
});

test("unknown addresses return a branded 404", async ({ page }) => {
  const response = await page.goto("/nothing-on-this-hook");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("There's nothing on this hook");
  await page.getByRole("link", { name: "Go to the home page" }).click();
  await expect(page).toHaveURL("/");
});

test.describe("forms without JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  let sql: ReturnType<typeof postgres>;

  test.beforeAll(() => {
    sql = postgres(process.env.TEST_DATABASE_URL!, { max: 1 });
  });
  test.afterAll(async () => { await sql.end(); });

  test("launch list validates inline and redirects when joined", async ({ page }) => {
    await page.goto("/notify");
    const email = page.getByRole("textbox", { name: "Email" });
    const submit = page.getByRole("button", { name: "Put me on the list" });
    await email.fill("not-an-address");
    await submit.click();
    await expect(page).toHaveURL("/notify");
    await expect(email).toHaveAccessibleDescription("Enter a valid email address.");
    await email.fill("browser-join@agency.example");
    await page.getByLabel("How many sites do you look after? (optional)").selectOption("6-50");
    await submit.click();
    await expect(page).toHaveURL("/notify/done");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("You're on the list");
    const rows = await sql`select sites from launch_list where email = 'browser-join@agency.example'`;
    expect([...rows]).toEqual([{ sites: "6-50" }]);
    await page.getByRole("link", { name: "Run free checks" }).click();
    await expect(page).toHaveURL("/#check");
  });

  test("support refuses bad email and oversized messages before showing success", async ({ page }) => {
    await page.goto("/support");
    const email = page.getByRole("textbox", { name: "Your email" });
    const message = page.getByRole("textbox", { name: "What's happening?" });
    const submit = page.getByRole("button", { name: "Send message" });
    await expect(message).toHaveAttribute("maxlength", "5000");
    await email.fill("nope");
    await message.fill("Help with my mail records");
    await submit.click();
    await expect(email).toHaveAccessibleDescription("Enter a valid email address.");
    await email.fill("browser-support@agency.example");
    await message.evaluate((element) => element.removeAttribute("maxlength"));
    await message.fill("x".repeat(5001));
    await submit.click();
    await expect(message).toHaveAccessibleDescription("Enter a message of 1 to 5,000 characters.");
    await message.fill("Help with my mail records");
    await submit.click();
    await expect(page.getByRole("status")).toHaveText("Your message was sent.");
    const rows = await sql`select message from support_messages where email = 'browser-support@agency.example'`;
    expect(rows.length).toBeGreaterThan(0);
    expect([...rows].every(({ message: stored }) => stored === "Help with my mail records")).toBe(true);
  });
});

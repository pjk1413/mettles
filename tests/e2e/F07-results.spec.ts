import { expect, test, type APIRequestContext } from "@playwright/test";

const fixtureHeaders = { "x-checker-token": "test-checker-token-at-least-32-characters" };
const tasksHeaders = { "x-tasks-token": "test-tasks-token-at-least-32-characters-ok" };

async function openResult(request: APIRequestContext, domain: string, address: string): Promise<string> {
  const check = await request.post("/api/checks", { data: { domain }, headers: { "x-forwarded-for": address } });
  expect(check.status()).toBe(201);
  const href = (await check.json()).href as string;
  const tick = await request.post("http://127.0.0.1:4411/tick", { headers: tasksHeaders });
  expect(tick.status()).toBe(200);
  return href;
}

test("shows the tool tabs and rechecks a changed DMARC record at the same URL", async ({ page, request, context }, info) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const status = (value: "missing" | "present") => request.post(`http://127.0.0.1:4413/dmarc/${value}`, { headers: fixtureHeaders });
  expect((await status("missing")).status()).toBe(204);
  try {
    const address = info.project.name === "phone" ? "192.0.2.151" : "192.0.2.152";
    await page.setExtraHTTPHeaders({ "x-forwarded-for": address });
    const href = await openResult(request, "alpha.example", address);
    const mail = `${href}/mail`;
    await page.goto(mail);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("One thing to fix: there's no DMARC record");
    await expect(page.getByText("Sign in to your DNS provider.")).toBeVisible();
    const suggestion = "v=DMARC1; p=none; rua=mailto:dmarc@alpha.example";
    await expect(page.getByText(suggestion, { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Copy value" }).click();
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(suggestion);
    await page.getByText("Send these steps to someone", { exact: true }).click();
    const to = await page.getByRole("link", { name: "Open email" }).getAttribute("href");
    const body = new URL(to!).searchParams.get("body");
    expect(body).toContain(suggestion);
    expect(body).toContain("Sign in to your DNS provider.");
    expect(body).toContain(`http://localhost:4410${mail}`);
    await page.getByRole("button", { name: "Copy steps" }).click();
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(body);

    expect((await status("present")).status()).toBe(204);
    await page.getByRole("button", { name: "I fixed it, check again" }).click();
    await expect(page).toHaveURL(mail);
    await expect(page.getByRole("heading", { name: "DMARC: passed", exact: true })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Check results" }).getByRole("link", { name: /Mail/ })).toContainText("All good");

    for (const [tool, label, heading] of [
      ["domain", "Domain", "The domain side is working"],
      ["links", "Links", "1 of 3 links on the home page is broken"],
      ["security", "Security", "One security header is missing"],
    ]) {
      await page.getByRole("navigation", { name: "Check results" }).getByRole("link", { name: new RegExp(label!) }).click();
      await expect(page).toHaveURL(`${href}/${tool}`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(heading!);
      await expect(page.getByRole("heading", { name: "What this doesn't tell you" })).toBeVisible();
    }
  } finally {
    await status("missing");
  }
});

test("validates a DKIM selector, checks it, and keeps it on the result", async ({ page, request }, info) => {
  const address = info.project.name === "phone" ? "192.0.2.153" : "192.0.2.154";
  await page.setExtraHTTPHeaders({ "x-forwarded-for": address });
  const href = await openResult(request, "alpha.example", address);
  await page.goto(`${href}/mail`);
  const selector = page.getByRole("textbox", { name: "DKIM selector" });
  await selector.fill("invalid/selector");
  await page.getByRole("button", { name: "Check DKIM" }).click();
  await expect(selector).toHaveAccessibleDescription("Enter a valid DKIM selector.");
  await selector.fill("s1");
  await page.getByRole("button", { name: "Check DKIM" }).click();
  await expect(page.getByRole("heading", { name: "DKIM: passed", exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("textbox", { name: "DKIM selector" })).toHaveValue("s1");
});

test("renders HTML in a record, title and link label as text", async ({ page, request }, info) => {
  const href = await openResult(request, "html.example", info.project.name === "phone" ? "192.0.2.155" : "192.0.2.156");
  const markup = "<img src=x onerror=window.fixtureInjected=1>";
  await page.goto(`${href}/mail`);
  await expect(page.getByText(`v=spf1 ${markup} -all`, { exact: true })).toBeVisible();
  await expect(page.locator('img[src="x"]')).toHaveCount(0);
  await page.goto(`${href}/links`);
  await expect(page.getByText(`Title ${markup}`, { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: new RegExp("Link <img src=x") })).toBeVisible();
  await expect(page.locator('img[src="x"]')).toHaveCount(0);
  expect(await page.evaluate(() => Object.hasOwn(window, "fixtureInjected"))).toBe(false);
});

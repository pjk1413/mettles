import { execFileSync } from "node:child_process";
import { expect, test } from "@playwright/test";
import { closeDb, resetClock, setClock } from "../../packages/core/src/providers";
import { FreeCheckLimit, reserveCheck } from "../../packages/core/src/limits";
import { startResult } from "../../packages/core/src/results";
import { useTestDatabase } from "../setup/test-env";

const tasks = { "x-tasks-token": "test-tasks-token-at-least-32-characters-ok" };

test("a free check progresses at a private address and shows the four counts", async ({ page, request }) => {
  let run!: () => void;
  const showChecking = new Promise<void>(resolve => { run = resolve; });
  await page.route("**/api/checks/*/*", async route => { await showChecking; await route.continue(); });
  await page.goto("/");
  await page.getByRole("textbox", { name: "Your domain" }).fill("https://AlPhA.example/about");
  await page.getByRole("button", { name: "Run free checks" }).click();
  await expect(page).toHaveURL(/\/r\/[a-z0-9._-]+$/i);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Checking alpha.example");
  run();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/3 things to fix/);
  const tabs = page.getByRole("navigation", { name: "Check results" });
  for (const [name, count] of [["Mail", "1 to fix"], ["Domain", "All good"], ["Links", "1 to fix"], ["Security", "1 to fix"]]) {
    await expect(tabs.getByRole("link", { name: new RegExp(name!) })).toHaveText(new RegExp(count!));
  }
  await expect(page.locator(".problem-tool")).toHaveText(["Mail", "Links", "Security"]);
  await expect(page.getByRole("heading", { name: "Working well" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Couldn't be checked" })).toBeVisible();
  const response = await request.get(page.url());
  expect(response.headers()["referrer-policy"]).toBe("no-referrer");
  expect(response.headers()["x-robots-tag"]).toContain("noindex");
  expect(await response.text()).toMatch(/name="robots" content="noindex, nofollow"/);
});

test("shows inline errors for invalid domain inputs and accepts a pasted web address", async ({ page, request }) => {
  await page.goto("/");
  const input = page.getByRole("textbox", { name: "Your domain" });
  for (const candidate of ["northpine", "cedar clinic", "127.0.0.1", ""]) {
    await input.fill(candidate);
    await page.getByRole("button", { name: "Run free checks" }).click();
    await expect(input).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByRole("alert").filter({ hasText: candidate ? `${candidate} doesn't look like a domain` : "Enter a domain" }))
      .toContainText("Include the ending, such as northpine.example.");
  }
  const started = await request.post("/api/checks", { data: { domain: "https://Www.Northpine.example/about" } });
  expect(started.status()).toBe(201);
  const { href } = await started.json();
  const result = await request.get(href);
  expect(await result.text()).toContain("www.northpine.example");
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  test("refreshes the checking page until the summary is ready", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("textbox", { name: "Your domain" }).fill("alpha.example");
    await page.getByRole("button", { name: "Run free checks" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Checking alpha.example");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(/3 things to fix/, { timeout: 22_000 });
    await expect(page).toHaveURL(/\/r\/[a-z0-9._-]+$/i);
  });
});

test("the worker finishes an unopened result", async ({ request, page }) => {
  const started = await request.post("/api/checks", { data: { domain: "alpha.example" }, headers: { "x-forwarded-for": "192.0.2.203" } });
  expect(started.status()).toBe(201);
  const { href } = await started.json();
  const tick = await request.post("http://127.0.0.1:4411/tick", { headers: tasks });
  expect(tick.status()).toBe(200);
  expect((await tick.json()).done.resultParts).toBeGreaterThanOrEqual(4);
  await page.goto(href);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/3 things to fix/);
});

test("the switch stops creation and expiry stays 410 after worker cleanup", async ({ request }) => {
  useTestDatabase();
  const runSwitch = (value: "off" | "on") => execFileSync("pnpm", ["switch", "free-checks", value], { env: process.env });
  try {
    const fresh = await request.post("/api/checks", { data: { domain: "alpha.example" }, headers: { "x-forwarded-for": "192.0.2.207" } });
    expect(fresh.status()).toBe(201);
    const existing = (await fresh.json()).href;
    expect(runSwitch("off").toString()).toContain("Free checks are off.");
    expect((await request.post("/api/checks", { data: { domain: "alpha.example" } })).status()).toBe(503);
    expect((await request.get(existing)).status()).toBe(200);
    expect(runSwitch("on").toString()).toContain("Free checks are on.");

    setClock(() => new Date("2020-01-01T00:00:00Z"));
    const old = await startResult("expired.example", "192.0.2.209");
    resetClock();
    if (old.state !== "started") throw new Error("Expected an old fixture result.");
    const expiredUrl = `/r/${old.key}`;
    const past = await request.get(expiredUrl);
    expect(past.status()).toBe(410);
    expect(await past.text()).toContain("This result has expired");
    expect((await request.get(expiredUrl + "x")).status()).toBe(404);
    const tick = await request.post("http://127.0.0.1:4411/tick", { headers: tasks });
    expect((await tick.json()).done.expiredResults).toBeGreaterThanOrEqual(1);
    expect((await request.get(expiredUrl)).status()).toBe(410);
  } finally {
    resetClock();
    runSwitch("on");
    await closeDb();
  }
});

test("shows a real wait next to the check field when the visitor limit is reached", async ({ page, request }, info) => {
  useTestDatabase();
  const visitor = info.project.name === "phone" ? "192.0.2.210" : "192.0.2.211";
  const headers = { "x-forwarded-for": visitor };
  const existing = await request.post("/api/checks", { data: { domain: "alpha.example" }, headers });
  expect(existing.status()).toBe(201);
  const { href } = await existing.json();
  try {
    const at = new Date();
    for (let i = 0; i < 10; i++) {
      try {
        await reserveCheck(`test${i}.example`, visitor, at);
      } catch (error) {
        if (!(error instanceof FreeCheckLimit)) throw error;
        break;
      }
    }
    await page.setExtraHTTPHeaders(headers);
    await page.goto("/");
    await page.getByRole("textbox", { name: "Your domain" }).fill("alpha.example");
    await page.getByRole("button", { name: "Run free checks" }).click();
    const feedback = page.locator("#check").getByRole("alert");
    await expect(feedback).toContainText("That's a lot of checks");
    await expect(feedback).toContainText(/You can run more in \d+ (minute|second)/);
    const repeated = await request.post("/api/checks", { data: { domain: "alpha.example" }, headers });
    expect(repeated.status()).toBe(429);
    const remaining = Number(repeated.headers()["retry-after"]);
    expect(remaining).toBeGreaterThan(0);
    expect(remaining).toBeLessThanOrEqual(900);
    expect((await request.get(href)).status()).toBe(200);
  } finally {
    await closeDb();
  }
});


test("uses a calm heading when the free check finds no problems", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("textbox", { name: "Your domain" }).fill("beta.example");
  await page.getByRole("button", { name: "Run free checks" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("No problems found", { timeout: 12_000 });
  await expect(page.locator(".result-problem")).toHaveCount(0);
});

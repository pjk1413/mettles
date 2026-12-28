import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

// Harness smoke journey. Product journeys get their own spec files as features land.
test("the home page opens with no accessibility problems", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
});

test("web sends security headers, and all three services are healthy", async ({ request }) => {
  const web = await request.get("/api/health");
  expect(await web.json()).toEqual({ ok: true });
  expect(web.headers()["x-content-type-options"]).toBe("nosniff");
  expect(web.headers()["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(web.headers()["x-powered-by"]).toBeUndefined();
  for (const port of [4411, 4412]) expect((await request.get(`http://localhost:${port}/health`)).status()).toBe(200);
});

test("the launch list accepts an email and refuses nonsense", async ({ request }) => {
  expect((await request.post("/api/launch-list", { data: { email: "owner@agency.example" } })).status()).toBe(201);
  const bad = await request.post("/api/launch-list", { data: { email: "nope" } });
  expect(bad.status()).toBe(400);
  expect((await bad.json()).error.code).toBe("bad_input");
});

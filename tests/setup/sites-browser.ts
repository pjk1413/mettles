import { randomUUID } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { expect, type Page } from "@playwright/test";

export const sitesOrigin = "http://localhost:4418";

export async function sitesAccount(page: Page, visitor: string) {
  const email = `sites-${randomUUID().slice(0, 12)}@agency.example`;
  await page.setExtraHTTPHeaders({ "x-forwarded-for": visitor });
  await page.goto(sitesOrigin + "/signup");
  await page.getByLabel("Work email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill("fixture sites password");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(sitesOrigin + "/signup/sent");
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
  await expect(page).toHaveURL(sitesOrigin + "/signin");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill("fixture sites password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(sitesOrigin + "/app");
  return email;
}

export async function payForSites(page: Page, plan: "Solo" | "Agency") {
  await page.goto(sitesOrigin + "/plan");
  await page.getByRole("button", { name: `Choose ${plan}` }).click();
  await expect(page.getByRole("heading", { name: "Fake checkout" })).toBeVisible();
  const checkout = new URL(page.url()).pathname;
  await page.getByRole("button", { name: "Confirm fake payment" }).click();
  await expect(page.getByRole("heading", { name: `You're on the ${plan} plan` })).toBeVisible();
  return checkout;
}

export async function reviewSites(page: Page, domains: string) {
  await page.getByLabel("Domains", { exact: true }).fill(domains);
  await page.getByRole("button", { name: "Review sites" }).click();
}

import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { payForSites, reviewSites, sitesAccount, sitesOrigin } from "../setup/sites-browser";

async function evidence(page: Page, info: TestInfo, name: string) {
  if (process.env.METTLES_F11_CAPTURE === "1") {
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: info.outputPath(`${name}-${info.project.name}.png`), fullPage: true, scale: "css" });
  }
}

function domains(count: number) {
  return Array.from({ length: count }, (_, index) => `site-${String(index + 1).padStart(2, "0")}.example`);
}

test("adds 50 sites, shows the phone menu and dashboard filters, and removes a selection", async ({ page }, info) => {
  await sitesAccount(page, info.project.name === "phone" ? "192.0.2.111" : "192.0.2.112");
  await payForSites(page, "Agency");
  await page.goto(sitesOrigin + "/app");
  await expect(page.getByRole("heading", { name: "Welcome. Let's fill the board." })).toBeVisible();
  if (info.project.name === "phone") await page.getByText("Menu", { exact: true }).click();
  const menu = page.getByRole("navigation", { name: info.project.name === "phone" ? "Phone menu" : "Main", exact: true });
  await expect(menu.getByRole("link")).toHaveText(["To fix", "Sites", "Jobs", "Reports", "Settings"]);
  if (info.project.name === "phone") await page.getByText("Menu", { exact: true }).click();
  else await expect(page.getByRole("progressbar", { name: "Sites used" })).toHaveAttribute("max", "50");
  await evidence(page, info, "Welcome");

  await page.getByRole("link", { name: /Add your first sites/ }).click();
  await expect(page).toHaveURL(sitesOrigin + "/app/sites/add");
  await expect(page.getByRole("heading", { name: "Add your first sites" })).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "mettles" })).toBeFocused();
  await expect(page.getByRole("link", { name: "mettles" })).toHaveCSS("outline-style", "solid");
  const textarea = page.getByLabel("Domains", { exact: true });
  await textarea.fill("https://Harborlight.example/about\nbrightwell.example\noakandiron.example\ncedar clinic");
  await textarea.dispatchEvent("paste");
  await expect(page.getByRole("heading", { name: "3 ready, 1 to correct" })).toBeVisible();
  await expect(page.getByText("cedarclinic.example", { exact: true })).toBeVisible();
  await evidence(page, info, "AddDomains");
  await reviewSites(page, domains(50).join("\n"));
  await expect(page.getByRole("heading", { name: "50 ready, 0 to correct" })).toBeVisible();
  await page.getByRole("button", { name: "Watch 50 sites" }).click();
  await expect(page).toHaveURL(sitesOrigin + "/app/sites");

  const listing = page.getByRole("table", { name: "Sites" });
  await expect(listing.getByRole("row")).toHaveCount(51);
  await expect(listing.getByText("Waiting for the first check")).toHaveCount(50);
  await expect(page.getByRole("heading", { name: "0 of 50 sites need you" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(page.viewportSize()?.width);
  await evidence(page, info, "Dashboard");
  if (info.project.name === "phone") {
    const viewport = page.viewportSize()!;
    await page.setViewportSize({ width: 320, height: viewport.height });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    await page.setViewportSize(viewport);
  }
  await page.getByRole("searchbox", { name: "Search sites" }).fill("site-21");
  await page.getByRole("button", { name: "Search" }).click();
  await expect(listing.getByRole("row")).toHaveCount(2);
  await expect(listing.getByText("site-21.example", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Need you (0)" }).click();
  await expect(page.getByText("Nothing needs you right now.")).toBeVisible();
  await page.getByRole("link", { name: "All (50)" }).click();
  await expect(listing.getByRole("row")).toHaveCount(2);

  await page.goto(sitesOrigin + "/app/sites/add");
  await reviewSites(page, "https://SITE-01.example/about\nsite-51.example");
  await expect(page.getByRole("heading", { name: "You've used all 50 sites" })).toBeVisible();
  await expect(page.getByText("Already added", { exact: true })).toBeVisible();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText("Only 0 more sites fit on your plan. Nothing was added.");
  await page.goto(sitesOrigin + "/app/settings/billing");
  await expect(page.getByRole("table", { name: "Workspace usage" }).getByRole("row", { name: /Sites.*50.*50/ })).toBeVisible();
  await page.getByRole("link", { name: "Choose sites to remove" }).click();
  await expect(page.getByText("choose 45 to remove", { exact: false })).toBeVisible();
  await page.getByRole("checkbox", { name: /site-01.example/ }).check();
  await page.getByRole("checkbox", { name: /site-02.example/ }).check();
  await expect(page.getByRole("status")).toHaveText("2 selected");
  await expect(page.getByText("Choose 43 more to fit the Solo plan.")).toBeVisible();
  await page.getByText("Remove 2 sites", { exact: true }).click();
  await expect(page.getByText("This stops their checks and deletes their history.", { exact: false })).toBeVisible();
  await evidence(page, info, "RemoveSites");
  await page.getByRole("button", { name: "Remove 2 sites now" }).click();
  await expect(page).toHaveURL(sitesOrigin + "/app/sites");
  await expect(listing.getByRole("row")).toHaveCount(49);
  await expect(listing.getByText("site-01.example", { exact: true })).toHaveCount(0);
  await expect(listing.getByText("site-02.example", { exact: true })).toHaveCount(0);
});

test("shows how many fit on Solo and leaves an over-limit batch untouched", async ({ page }, info) => {
  await sitesAccount(page, info.project.name === "phone" ? "192.0.2.113" : "192.0.2.114");
  await payForSites(page, "Solo");
  await page.goto(sitesOrigin + "/app/sites/add");
  await reviewSites(page, domains(6).join("\n"));
  await expect(page.getByRole("main").getByRole("alert")).toHaveText("Only 5 more sites fit on your plan. Nothing was added.");
  await expect(page.getByRole("button", { name: "Watch 6 sites" })).toBeDisabled();
  await evidence(page, info, "SiteLimit");
  await page.goto(sitesOrigin + "/app/sites");
  await expect(page.getByText("No sites yet.")).toBeVisible();
});

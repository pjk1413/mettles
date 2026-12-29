import { expect, test } from "@playwright/test";
import { alphaSite, setFixture, tick } from "../setup/acceptance-journey";
import { payForSites, reviewSites, sitesAccount, sitesOrigin } from "../setup/sites-browser";

test("reports a failed link page as unknown on the site and public report while preserving its last rows", async ({ page, request }, info) => {
  test.setTimeout(60_000);
  const capture = (name: string) => process.env.METTLES_F25_CAPTURE === "1"
    ? page.screenshot({ path: info.outputPath(`${name}-${info.project.name}.png`), fullPage: true, scale: "css" }) : undefined;
  await setFixture(request, "/links-watch/normal");
  try {
    await sitesAccount(page, info.project.name === "phone" ? "192.0.2.247" : "192.0.2.248");
    await payForSites(page, "Agency");
    await page.goto(sitesOrigin + "/app/sites/add");
    await reviewSites(page, "alpha.example");
    await page.getByRole("button", { name: "Watch 1 site", exact: true }).click();
    await expect(page).toHaveURL(sitesOrigin + "/app/sites");
    await tick(request);
    await page.goto(alphaSite);
    await page.getByRole("link", { name: "Add a page" }).click();
    await page.getByLabel("Page address").fill("/hub");
    await page.getByLabel("Links to skip (optional)").fill("/skipped");
    await page.getByRole("button", { name: "Start checking" }).click();
    await expect(page.getByRole("heading", { name: "4 links found" })).toBeVisible();
    await page.getByRole("link", { name: "See all links" }).click();
    const table = page.getByRole("table", { name: "Links on this page" });
    await expect(table.getByRole("row")).toHaveCount(5);
    await setFixture(request, "/links-watch/unavailable");
    await page.getByRole("button", { name: "Check now", exact: true }).click();
    await expect(page.getByRole("heading", { name: "The page didn’t open" })).toBeVisible();
    await expect(table.getByRole("row")).toHaveCount(5);
    await page.goto(alphaSite);
    await expect(page.getByText("Couldn’t check 1 page", { exact: true })).toBeVisible();
    await expect(page.getByText("Nothing needs you on this site", { exact: true })).toBeVisible();
    await capture("SiteLinkPageUnavailable");
    await page.getByRole("link", { name: "Create client report", exact: true }).click();
    await page.getByRole("button", { name: "Create link", exact: true }).click();
    const report = page.getByRole("link", { name: "View report for alpha.example", exact: true });
    await expect(report).toBeVisible();
    await page.goto(new URL((await report.getAttribute("href"))!, sitesOrigin).href);
    const linkRow = page.getByRole("region", { name: "What’s being watched" }).getByRole("listitem")
      .filter({ has: page.getByText("Links", { exact: true }) });
    await expect(linkRow).toBeVisible();
    await expect(linkRow).toContainText("Couldn’t check 1 page");
    await expect(linkRow).not.toContainText("working");
    await capture("ReportLinkPageUnavailable");
  } finally {
    await setFixture(request, "/links-watch/normal");
  }
});

import { devices, expect, test } from "@playwright/test";

const pages = [
  ["/", "whatever breaks on a website"],
  ["/watch", "before your client calls you"],
  ["/pricing", "From $12 a month to watch."],
  ["/support", "How can we help?"],
  ["/terms", "Terms of service"],
  ["/privacy", "Privacy policy"],
  ["/notify", "Be first when Watch opens"],
  ["/notify/done", "when paid plans open"],
  ["/guides/spf", "More than 10 lookups"],
  ["/dkim", "The selector follows s=."],
  ["/dmarc", "Tighten it in three moves"],
  ["/mx", "Lower numbers go first."],
] as const;
const origin = "http://localhost:4410";

test("serves each public page's content and unique metadata in HTML, and publishes the public routes", async ({ request }) => {
  const titles = new Set<string>();
  const descriptions = new Set<string>();
  for (const [path, text] of pages) {
    const response = await request.get(path);
    expect(response.status(), path).toBe(200);
    const html = await response.text();
    expect(html.match(/<h1(?: |>)/gu)?.length, path).toBe(1);
    expect(html.match(/<main>(.*?)<\/main>/su)?.[1], path).toContain(text);
    const title = html.match(/<title>([^<]+)<\/title>/u)?.[1];
    const description = html.match(/<meta name="description" content="([^"]+)"/u)?.[1];
    expect(title, path).toBeTruthy();
    expect(description, path).toBeTruthy();
    titles.add(title!);
    descriptions.add(description!);
    const canonical = html.match(/<link rel="canonical" href="([^"]+)"/u)?.[1];
    expect(canonical, path).toBeTruthy();
    expect(new URL(canonical!).href, path).toBe(origin + path);
  }
  expect(titles.size).toBe(pages.length);
  expect(descriptions.size).toBe(pages.length);

  const alias = await request.get("/guides/dmarc");
  expect(await alias.text()).toContain(`<link rel="canonical" href="${origin}/dmarc"`);
  const sitemap = await request.get("/sitemap.xml");
  expect(sitemap.status()).toBe(200);
  const urls = Array.from((await sitemap.text()).matchAll(/<loc>([^<]+)<\/loc>/gu), match => match[1]).sort();
  expect(urls).toEqual(pages.map(([path]) => origin + path).sort());
  const robots = await request.get("/robots.txt");
  expect(robots.status()).toBe(200);
  const lines = (await robots.text()).split(/\r?\n/u);
  expect(lines).toEqual(expect.arrayContaining([
    "User-Agent: *", "Allow: /", "Disallow: /app", "Disallow: /r", "Disallow: /report", "Disallow: /api", `Sitemap: ${origin}/sitemap.xml`,
  ]));
});

for (const [index, [path, type]] of ([
  ["/guides/spf", "SPF"],
  ["/dkim", "DKIM"],
  ["/dmarc", "DMARC"],
  ["/mx", "MX"],
] as const).entries()) {
  test(`${type} guide starts a free check and opens Mail`, async ({ page }, info) => {
    const address = 60 + index + (info.project.name === "desktop" ? 4 : 0);
    await page.setExtraHTTPHeaders({ "x-forwarded-for": `192.0.2.${address}` });
    await page.goto(path);
    const related = page.getByRole("navigation", { name: "Read next" }).getByRole("link");
    expect(await related.evaluateAll(links => links.map(link => link.getAttribute("href")))).toEqual(
      ["/guides/spf", "/dkim", "/dmarc", "/mx"].filter(next => next !== path),
    );
    await page.getByRole("textbox", { name: "Your domain" }).fill("beta.example");
    await page.getByRole("button", { name: `Check my ${type}` }).click();
    await expect(page).toHaveURL(/\/r\/[^/]+\/mail$/u);
    await expect(page.getByRole("heading", { name: "DMARC: passed", exact: true })).toBeVisible();
  });
}

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the SPF form and Mail result work using server HTML", async ({ page }, info) => {
    await page.setExtraHTTPHeaders({ "x-forwarded-for": info.project.name === "phone" ? "192.0.2.68" : "192.0.2.69" });
    await page.goto("/guides/spf");
    await page.getByRole("textbox", { name: "Your domain" }).fill("beta.example");
    await page.getByRole("button", { name: "Check my SPF" }).click();
    await expect(page).toHaveURL(/\/r\/[^/]+\/mail$/u);
    await expect(page.getByRole("heading", { name: "DMARC: passed", exact: true })).toBeVisible();
  });
});

type LayoutShift = PerformanceEntry & { value: number; hadRecentInput: boolean };
type VitalSamples = { lcp: number; shifts: { time: number; value: number }[] };
declare global {
  interface Window { vitalSamples: VitalSamples }
}

test("the production home and DMARC guide meet the throttled phone budgets", async ({ browser }) => {
  for (const path of ["/", "/guides/dmarc"]) {
    const context = await browser.newContext({ ...devices["Pixel 7"], viewport: { width: 390, height: 844 } });
    try {
      const page = await context.newPage();
      const session = await context.newCDPSession(page);
      await session.send("Network.enable");
      await session.send("Network.setCacheDisabled", { cacheDisabled: true });
      await session.send("Network.emulateNetworkConditions", {
        offline: false, latency: 150, downloadThroughput: 200_000, uploadThroughput: 93_750,
        connectionType: "cellular4g",
      });
      await session.send("Emulation.setCPUThrottlingRate", { rate: 4 });
      await page.addInitScript(() => {
        const samples: VitalSamples = { lcp: 0, shifts: [] };
        window.vitalSamples = samples;
        new PerformanceObserver(list => {
          for (const entry of list.getEntries()) samples.lcp = entry.startTime;
        }).observe({ type: "largest-contentful-paint", buffered: true });
        new PerformanceObserver(list => {
          for (const entry of list.getEntries() as LayoutShift[]) {
            if (!entry.hadRecentInput) samples.shifts.push({ time: entry.startTime, value: entry.value });
          }
        }).observe({ type: "layout-shift", buffered: true });
      });
      const response = await page.goto(origin + path);
      expect(response?.status(), path).toBe(200);
      await page.evaluate(async () => { await document.fonts.ready; });
      await expect.poll(() => page.evaluate(() => window.vitalSamples.lcp)).toBeGreaterThan(0);
      // Leave two frames for layout and observer delivery after fonts have loaded.
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const { lcp, shifts } = await page.evaluate(() => window.vitalSamples);
      let cls = 0;
      let first = -Infinity;
      let last = -Infinity;
      let score = 0;
      for (const { time, value } of shifts) {
        if (time - last >= 1_000 || time - first >= 5_000) { first = time; score = 0; }
        last = time;
        score += value;
        cls = Math.max(cls, score);
      }
      console.log(`${path} LCP ${Math.round(lcp)} ms, CLS ${cls.toFixed(4)}`);
      expect(lcp, path).toBeLessThan(2_500);
      expect(cls, path).toBeLessThan(0.1);
    } finally {
      await context.close();
    }
  }
});

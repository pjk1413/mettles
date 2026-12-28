# F08 verification

- All four guides submitted a free check against the fake checker and opened its Mail result. The SPF flow also ran with JavaScript disabled.
- Raw HTML contained the main copy and exactly one H1 for all 12 public routes. Each had its own title, description, and canonical address. The sitemap matched the 12 canonical URLs, and robots excluded the four private path prefixes.
- Removing the result exclusion from robots made the browser test fail on the missing `Disallow: /r`. Restoring the exclusion returned it to green.
- Compared the four guides with the approved screens at 390 and 1280 px. Confirmed the highlighted examples, record strips, instructions, related links, keyboard focus, and no page overflow at either width.

| Guide | 390 × 844 | 1280 × 900 |
|---|---|---|
| Home | [Phone](Main-phone.png) | [Desktop](Main-desktop.png) |
| SPF | [Phone](GuideSPF-phone.png) | [Desktop](GuideSPF-desktop.png) |
| DKIM | [Phone](GuideDKIM-phone.png) | [Desktop](GuideDKIM-desktop.png) |
| DMARC | [Phone](Guide-phone.png) | [Desktop](Guide-desktop.png) |
| MX | [Phone](GuideMX-phone.png) | [Desktop](GuideMX-desktop.png) |

The production performance run used a cold browser cache, 150 ms latency, 1.6 Mbps down, 750 Kbps up, and 4× CPU slowdown at 390 px. The budgets were 2.5 s LCP and 0.1 CLS on each route.

| Route | Highest LCP across both runs | Highest CLS |
|---|---:|---:|
| `/` | 1,148 ms | 0.0000 |
| `/guides/dmarc` | 744 ms | 0.0000 |

`pnpm verify` passed with 286 tests, builds, and startup checks. `pnpm e2e` passed all 48 browser tests.

The first Linux CI run measured home CLS of 0.3208. The web app now preloads the approved local font with a metric-adjusted fallback, and the phone navigation leaves enough room for fallback text. The table shows the local rerun after that change.

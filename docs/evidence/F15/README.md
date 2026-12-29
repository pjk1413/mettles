# F15 verification

- `pnpm verify` passed 366 tests across 34 files, builds and startup checks. `pnpm e2e` passed all 80 browser tests.
- The home page was offered without being added automatically. Adding `/hub` checked it immediately, counted its internal and external links, and skipped both a customer-supplied path and the standard logout path. The Solo limit held at five pages under concurrent additions.
- The browser showed every saved link, with the missing file and new destination first once both were confirmed. A refused link was shown as unknown. When the source page failed, the page kept its last good rows and said it would try again in an hour. Stopping the page removed its saved checks.
- Controlled tests covered the ten-minute boundary, a timeout interrupting confirmation, and two pages contributing to one site issue. Removing the ten-minute delay made the boundary test fail. The delay was restored.
- One digest contained both confirmed problems. Per-link Ignore removed the missing file from monitoring, and This was expected established the new destination. A later failure on the same day reused the site’s issue and generated no second opening email. An unsent recovery stayed held while that issue was open again.
- Two workspaces added the same hostname. Each could access its own page list, and the second received 404 for the first workspace’s page UUID. The service tests also refused the other workspace’s check, stop, ignore, and expected actions.
- Compared AddPage, LinkPage, SiteFern, EmailLinks, and the States2 unavailable-page message at the approved widths.

| Screen | Phone | Desktop |
|---|---|---|
| Add a page | [390 px](AddPage-phone.png) | [1280 px](AddPage-desktop.png) |
| Link results | [390 px](LinkPage-phone.png) | [1280 px](LinkPage-desktop.png) |
| Site with link problems | [390 px](SiteFern-phone.png) | [1280 px](SiteFern-desktop.png) |
| Link digest | [390 px](EmailLinks-phone.png) | [680 px](EmailLinks-desktop.png) |
| Source unavailable | [390 px](States2-phone.png) | [1280 px](States2-desktop.png) |

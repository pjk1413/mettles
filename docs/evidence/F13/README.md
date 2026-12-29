# F13 verification

- `pnpm verify` passed 347 tests across 31 files, builds and startup checks. `pnpm e2e` passed all 76 browser tests.
- The fake checker changed alpha.example’s MX target. A tick noticed the change and a later tick confirmed it. To fix showed the issue under Do these now, with the certificate fixture in Fix these this week. Each row opened the corresponding issue on its site. Core tests checked newest-first ordering within urgency.
- The MX fix showed Before, Now and the steps. The clipboard text matched the email body and included the public domain and old MX value. The body contained no private URL. Tests distinguished a changed mail server from a priority-only change and a site that accepts no mail.
- With the change still present, a manual check reported it. A second check on the site was refused inside a minute. Restoring the fixture and checking again resolved the issue and moved it to Recent changes. A concurrent check on a different issue on the same site received the same limit. Removing the limit made that test fail. The limit was restored.
- The browser marked a removed DMARC record expected and used Undo to reopen it. Core tests checked both sides of the 30-day limit and verified that 51 later entries could not displace an eligible Undo action.
- Site settings saved the enabled groups and a DKIM selector, paused and resumed checks and alerts, and displayed the removal warning before deleting the site. The checker used the new selector without presenting an old reading as current. Changing settings preserved the in-flight lease.
- Overview and dashboard distinguished known checks from unknown or unconfirmed results. A healthy certificate renewal appeared in history. The isolation inventory requested the new site address as a second workspace and verified 404 without site content.
- Compared the overview, the mail, certificate and DMARC fixes, and the healthy and no-alert states with the approved layouts at both widths. The F13 healthy state uses the SiteNorth layout. The partial-links row in SiteTidewater belongs to F15.

| Screen | 390 px | 1280 px |
|---|---|---|
| To fix | [Phone](Overview-phone.png) | [Desktop](Overview-desktop.png) |
| MX fix | [Phone](Domain-phone.png) | [Desktop](Domain-desktop.png) |
| Certificate fix | [Phone](SiteBright-phone.png) | [Desktop](SiteBright-desktop.png) |
| DMARC fix | [Phone](SiteOak-phone.png) | [Desktop](SiteOak-desktop.png) |
| Healthy site | [Phone](SiteNorth-phone.png) | [Desktop](SiteNorth-desktop.png) |
| No alerts | [Phone](States-phone.png) | [Desktop](States-desktop.png) |

# F11 verification

- Fresh `./init.sh` passed `pnpm verify` with 317 tests across 27 files. `pnpm e2e` passed all 72 browser tests.
- The browser reviewed a pasted batch, normalized a copied URL, showed the suggested domain for a line with spaces, added 50 sites, and listed every site with its waiting status. Search and the All and Need you filters worked. Billing counted the saved sites.
- A six-site batch on an empty Solo workspace displayed five available slots and added nothing. At 50 sites, Agency could not add another. A simultaneous-addition test admitted one whole batch, with no partial rows from the other.
- The downgrade path showed 45 sites to remove from a 50-site workspace, then 43 more after selecting two. The removal form explained the loss of checks and history before deleting the selection.
- The isolation test inventoried every implemented web page and API. Public routes kept their documented behavior. Customer B received 404 for A's private checkout, receipt, and site removal, and could not read A's site through the workspace pages. The same removal with an absent UUID returned 404. Mixed ownership in a deletion rolled back the transaction.
- Removing the 50-line server check made the overflow test insert 50 rows from a 51-line batch and fail. Removing one address from the isolation inventory made its completeness test fail. Both changes were restored.
- Compared the approved phone and desktop designs with the screenshots. On phone, the sidebar opened as a Menu button and the dashboard also fit at 320 px. The screenshot statuses say Waiting because scheduled checks land in F12.

| Screen | 390 px | 1280 px |
|---|---|---|
| Welcome | [Phone](Welcome-phone.png) | [Desktop](Welcome-desktop.png) |
| Add sites | [Phone](AddDomains-phone.png) | [Desktop](AddDomains-desktop.png) |
| Dashboard | [Phone](Dashboard-phone.png) | [Desktop](Dashboard-desktop.png) |
| Remove sites | [Phone](RemoveSites-phone.png) | [Desktop](RemoveSites-desktop.png) |
| Plan limit | [Phone](SiteLimit-phone.png) | [Desktop](SiteLimit-desktop.png) |

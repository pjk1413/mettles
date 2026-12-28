# F07 verification

- `pnpm verify` passed with 286 tests, builds, and startup checks. `pnpm e2e` passed all 34 browser tests.
- The copy tests found a title and explanation for every finding code emitted by F03–F05, with steps for actionable codes.
- A browser test added a DMARC record to the loopback DNS fixture and saw Mail pass at the same result address after rechecking. It also compared the copy and email steps with the displayed DNS suggestion.
- Added a DKIM selector, rejected a malformed selector, and verified that the saved selector survived a reload. The browser displayed HTML in the SPF record, page title, and link text as literal text.
- Removing the lease revision condition let an earlier mail attempt overwrite a newer recheck. The corresponding test failed. Restoring the condition returned the suite to green.
- Compared the layouts with the approved screens at 390 and 1280 px and checked keyboard focus on each result page.

| View | 390 × 844 | 1280 × 900 |
|---|---|---|
| Mail | [Phone](Result-phone.png) | [Desktop](Result-desktop.png) |
| Domain | [Phone](CheckDomain-phone.png) | [Desktop](CheckDomain-desktop.png) |
| Links | [Phone](CheckLinks-phone.png) | [Desktop](CheckLinks-desktop.png) |
| Security | [Phone](CheckSecurity-phone.png) | [Desktop](CheckSecurity-desktop.png) |

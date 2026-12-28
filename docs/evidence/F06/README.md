# F06 verification

- `pnpm verify` passed with 283 tests, successful builds, and startup checks. `pnpm e2e` passed 28 browser tests.
- Browser journeys covered progress, the automatic summary, no-script refresh, pasted and invalid domains, the pause switch, a rate-limit wait, and the recovery of an unopened result by the worker.
- Database tests covered simultaneous claims, overlapping ticks, two-minute takeover, a third exhausted attempt, atomic visitor and domain limits, and deleting results and their parts at 30 days. The browser verified a 410 after cleanup and 404 for a wrong key.
- Removing the attempt match from the completion write let an earlier claimant overwrite the active attempt. The lease test failed. Restoring the match returned the suite to green.
- Compared the captures at 390 and 1280 px with Main, Checking, CheckAll and the relevant States messages. Screens show actual loopback findings.

| View | 390 × 844 | 1280 × 900 |
|---|---|---|
| Home | [Phone](Main-phone.png) | [Desktop](Main-desktop.png) |
| Checking | [Phone](Checking-phone.png) | [Desktop](Checking-desktop.png) |
| Summary | [Phone](CheckAll-phone.png) | [Desktop](CheckAll-desktop.png) |
| Invalid domain | [Phone](InvalidDomain-phone.png) | [Desktop](InvalidDomain-desktop.png) |
| Rate limit | [Phone](Limit-phone.png) | [Desktop](Limit-desktop.png) |
| Expired result | [Phone](Expired-phone.png) | [Desktop](Expired-desktop.png) |

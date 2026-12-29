# F12 verification

- `pnpm verify` passed all 338 tests across 29 files, the application builds and startup checks. `pnpm e2e` passed all 72 browser tests.
- The first tick checked all three monitors created with a site and saved their first known readings. Repeating the same result advanced its last-seen time. Removing the site cascaded through its checks, issues and observations.
- Local DNS, HTTP and TLS fixtures covered MX, NS, SPF, DMARC, saved DKIM, A, AAAA, CNAME, other TXT, redirect host, redirect path and hops, certificate and availability. Controlled ticks checked urgency and saved before and after values. A new address set needed confirmation even during the first day. Rotation across three already-known A records produced no issue.
- A disappeared change, an unknown DNS response, an unrepresentable TXT value and an HTTP 429 produced no issue. A 503, timeout and absence of an address each needed confirmation. A matching baseline closed the issue. “This was expected” changed the baseline and could be undone by the owning workspace. Undo was refused after a newer healthy baseline replaced it.
- One long-lived certificate issue recorded the 30-, 14-, 7- and 1-day milestones once each, with urgency changing to now on day 1. A 100-day certificate started at 14 days. A certificate with a different name needed confirmation.
- Overlapping workers performed each monitor once, expired leases were reclaimed, and a stale holder could not complete a newer claim. The scheduler stopped claiming at four minutes and spread 50 sites across later ticks. Removing `SKIP LOCKED` made the held-row test fail by waiting on the lock. The clause was restored.
- Workspace locking covered concurrent monitor writes and changes to billing access. Paused and unpaid sites skipped checks. Cancelled subscriptions with paid time and renewals still in grace continued. Daily cleanup used the active plan's retention, preserved open issues and baselines, and retained history while access was paused.

F12 has no screens. The worker and checker exercised local fixtures with no outbound messages.

The built local worker returned 401 without its scheduler token. With the fake token it completed 147 due monitors through the fixture checker.

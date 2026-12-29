### 2026-12-27: harness initialization (Claude)
- New repo, modeled on Concourse C. Every layer has real code: the launch list (core, API, migration), domain parsing (checks), and healthy web, worker and checker services.
- `./init.sh` passes from a clean clone with no database. `pnpm verify`: pass (34 tests, build, startup refusals). `pnpm e2e`: 6 passed.
- Planted violations were caught, each with its fix in the message: a checker import of core, a query outside a repo, wall clock, `process.env`, a direct `fetch`, a table without row level security, an edited feature step, and a pass without evidence.
- Run on Linux with Node 22 and Postgres 16. Not yet run on the Mac mini.
- Next: F01.

### 2026-12-28: F01 Site shell and public pages
- `./init.sh` passed on the Mac after PostgreSQL 17 was installed. Corepack fetched the pinned pnpm from the npm registry's .com endpoint after the .org endpoint timed out.
- Built the public pages, launch-list form, support form and error pages. Paid buttons lead to the launch list.
- `pnpm verify`: 39 tests passed and builds verified. `pnpm e2e`: 14 passed. [Evidence](docs/evidence/F01/README.md) includes both viewports, the persistence mutation and sanitized error behavior.
- Next: F02.

### 2026-12-28: F02 Safe lookups and the fixture internet
- Added DNS, HTTP and TLS transports that validate targets before connecting, and loopback fixtures for network tests.
- `pnpm verify`: 96 tests passed, including the production checker probe. `pnpm e2e`: 14 passed. [Evidence](docs/evidence/F02/README.md) records the network limits, cleanup, and mutation.
- Next: F03.

### 2026-12-28: F03 Mail check
- The checker returns SPF, MX, DMARC and DKIM findings with record parts.
- `pnpm verify` passed (198 tests, builds and startup checks). `pnpm e2e` passed (14 tests).
- The 11-lookup test caught a raised limit. See [F03 evidence](docs/evidence/F03/README.md) for the rule cases and per-lookup DNS failures.
- Next: F04 Domain check.

### 2026-12-28: F04 Domain check
- The checker returns domain findings and the record, certificate, and redirect values Watch will compare.
- `pnpm verify` passed (243 tests, builds and startup checks). `pnpm e2e` passed (14 tests).
- The five-day certificate test caught a reduced problem threshold. See [F04 evidence](docs/evidence/F04/README.md).
- Next: F05 Links and security headers checks.

### 2026-12-28: F05 Links and security headers checks
- The checker returns Links and Security findings from guarded requests.
- `pnpm verify` passed (271 tests, builds and startup checks). `pnpm e2e` passed (14 tests).
- The shared redirect fixture detected a third concurrent request when the limit was raised. See [F05 evidence](docs/evidence/F05/README.md).
- Next: F06 Run a free check.

### 2026-12-28: F06 Run a free check
- Visitors can run and share the four free checks, and the worker finishes abandoned results.
- `pnpm verify` passed (283 tests, builds and startup checks). `pnpm e2e` passed (28 tests).
- The stale-lease test detected a missing attempt fence. See [F06 evidence](docs/evidence/F06/README.md) for both viewport sizes and browser journeys.
- Next: F07 Results and fixes.

### 2026-12-28: F07 Results and fixes
- The four result pages explain findings, show suggested values, and support fresh rechecks and saved DKIM selectors.
- `pnpm verify` passed (286 tests, builds and startup checks). `pnpm e2e` passed (34 tests).
- The recheck test detected removal of the lease revision check. See [F07 evidence](docs/evidence/F07/README.md) for browser journeys and screenshots.
- Next: F08 Mail guides and search.

### 2026-12-28: F08 Mail guides and search
- The four mail guides open free Mail results, and the public pages have canonical metadata, a sitemap, and crawl rules.
- `pnpm verify` passed (286 tests, builds and startup checks). `pnpm e2e` passed (48 tests).
- After correcting the first Linux CI layout shift, local throttled phone LCP was at most 1,148 ms on home and 744 ms on the DMARC guide. CLS was 0.0000 on both.
- Removing the result crawler exclusion failed the metadata test. See [F08 evidence](docs/evidence/F08/README.md) for all screenshots and browser checks.
- Next: F09 Accounts.

### 2026-12-28: F09 Accounts
- Accounts support signup, email confirmation, sign-in, password reset and sign-out. The worker retries emails through the outbox.
- `pnpm verify` passed (299 tests, builds and startup checks). `pnpm e2e` passed (58 tests).
- A verified fake account signed in across both signup modes. The browser checked the Origin and rejected the old cookie after reset.
- Removing session revocation made the reset test fail. See [F09 evidence](docs/evidence/F09/README.md) for screenshots and adapter and outbox checks.
- Next: F10 Plans and payment.

### 2026-12-28: F10 Plans and payment
- One workspace per user, with provider-confirmed Watch plans, Billing, and payment recovery.
- `./init.sh` ran `pnpm verify` (312 tests, builds, startup checks). `pnpm e2e` passed (64 tests).
- Stripe webhook tests reconciled all 24 delivery orders. Billing observed the paid term and the three-day grace period.
- A limit mutation admitted all 20 requests and failed the concurrency test. See [F10 evidence](docs/evidence/F10/README.md) for the browser journey and screenshots.
- Next: F11 Sites.

### 2026-12-28: F11 Sites
- Workspaces can add, search and remove sites, with plan limits and a private site list.
- Fresh `./init.sh` passed `pnpm verify` with 317 tests. `pnpm e2e` passed 72 browser tests.
- The overflow and missing-route tests failed with their respective checks temporarily removed. Both checks were restored.
- Reviewed 12/12. Verification and ten screen captures are in [F11 evidence](docs/evidence/F11/README.md).
- Next: F12 Watching.

### 2026-12-28: F12 Watching
- Scheduled checks confirm changes, track recovery and certificate reminders, and retain history to the plan’s limit.
- `pnpm verify` passed 338 tests, builds and startup checks. `pnpm e2e` passed 72 browser tests.
- The local worker reached the fixture checker through the authenticated tick. Removing SKIP LOCKED made the lock regression fail, and the clause was restored.
- Reviewed 12/12. See [F12 evidence](docs/evidence/F12/README.md) for the fixture cases and lease checks.
- Next: F13 To fix and site pages.

### 2026-12-28: F13 To fix and site pages
- To fix groups confirmed issues by urgency, and site pages show repairs, history, and monitoring settings.
- `pnpm verify` passed 347 tests, builds and startup checks. `pnpm e2e` passed 76 browser tests.
- The browser changed and restored an MX record through the local checker and worker, followed the issue from To fix, and saw its recovery. Removing the one-minute limit made the concurrent recheck test fail. The limit was restored.
- Reviewed 12/12. Verification and twelve screen captures are in [F13 evidence](docs/evidence/F13/README.md).
- Next: F14 Email alerts.

### 2026-12-28: F14 Email alerts
- Confirmed recipients get grouped alerts and recoveries. Quiet hours, email actions, retries, and outage safeguards are in place.
- `pnpm verify` passed 359 tests, builds and startup checks. `pnpm e2e` passed 78 browser tests.
- Fake delivery verified one digest for 40 sites per recipient, quiet-hours release through a clock change, and no duplicate after a mid-send crash. Removing the quiet hold made the controlled test fail. The hold was restored.
- Reviewed 12/12. Verification and eight screen captures are in [F14 evidence](docs/evidence/F14/README.md).
- Next: F15 Links watching.

### 2026-12-28: F15 Links watching
- Customers can choose pages and receive one daily digest for a site’s confirmed broken links and new destinations.
- `pnpm verify` passed 366 tests, builds and startup checks. `pnpm e2e` passed 80 browser tests.
- The local checker found a broken file and changed destination. The worker grouped them into one digest and kept the previous results after the source page failed.
- Removing the ten-minute delay made the boundary test fail. The delay was restored. Reviewed 12/12. See [F15 evidence](docs/evidence/F15/README.md) for the ten screen captures.
- Next: F16 Security header watching.

### 2026-12-28: F16 Security header watching
- Customers can review six security headers, recheck them on demand, and opt in to one email for confirmed losses.
- `pnpm verify` passed 373 tests, builds and startup checks. `pnpm e2e` passed 82 browser tests.
- The fake worker confirmed one grouped issue for removal and weaker protection. Manual recheck updated the page and opt-in delivered one email after the default-off period.
- Removing the comparison for shorter HSTS made the regression test fail. The comparison was restored. Reviewed 12/12. See [F16 evidence](docs/evidence/F16/README.md) for six screen captures.
- Next: F17 Jobs.

### 2026-12-29: F17 Jobs
- Customers can connect scheduled jobs, review their check-ins, and get an alert when a run is missed.
- `pnpm verify` passed 387 tests, builds and startup checks. `pnpm e2e` passed 84 browser tests.
- The fake ping endpoint met 200 ms with 1,001 jobs. The worker sent one opening and one recovery email and kept recording while alerts were paused.
- Reverting the early-window comparison made the boundary regression fail. The comparison was restored. Reviewed 12/12. See [F17 evidence](docs/evidence/F17/README.md) for screenshots and timings.
- Main CI exposed equal timestamps in an older watching fixture. The test now advances one millisecond before accepting the change and still checks the exact history order.
- Next: F18 Slack and webhook alerts.

### 2026-12-29: F18 Slack and webhook alerts
- Watch customers can send alerts to Slack or a signed webhook, with independent delivery retries and visible failures.
- `pnpm verify` passed 393 tests, builds and startup checks. `pnpm e2e` passed 86 browser tests.
- The fake Slack installation, selected channel, test, revocation and email fallback passed. The checker sent the signed JSON, refused private addresses and left email delivery independent.
- Removing cancellation of an unsent opening made the recovery regression fail. The cancellation was restored. Reviewed 12/12. See [F18 evidence](docs/evidence/F18/README.md) for six screen captures.
- Next: F19 Prove you control a site.

### 2026-12-29: F19 Prove you control a site
- Customers can prove site ownership with DNS or an HTTPS file and see proof status in Account.
- `pnpm verify` passed 405 tests, builds and startup checks. `pnpm e2e` passed 88 browser tests.
- The worker found a proof, emailed the owner and kept their proof active until two weekly misses. The opposite workspace kept its separately proved status.
- Removing the parent TXT lookup made the regression fail. The lookup was restored. Reviewed 12/12. See [F19 evidence](docs/evidence/F19/README.md) for six screen captures.
- Next: F20 Form tests.

### 2026-12-29: F20 Form tests
- Proved sites can send daily marked test leads, show delivery history, and alert after two missed leads.
- Verified HTML compatibility, the proof gate, signed mail, the confirmation retry and recovery, and a lost send acknowledgement.
- 424 verification tests and 90 browser tests passed. Compared 14 captures with the approved designs.
- Mutation verified the arrival deadline. Fresh review scored 12/12. [Evidence](../../evidence/F20/README.md).
- Next: F21 Client reports.

### 2026-12-29: F21 Client reports
- Agency workspaces can share and revoke a private-by-link client report for one site.
- Created, copied, opened, cancelled revocation and revoked from the Reports page. Verified same public 404 for revocation, a wrong key, site removal and downgrade.
- 428 verification tests and 92 browser tests passed. Compared six screen captures and inspected the 24 printed table rows on both paper sizes.
- Mutation verified the public Agency gate. Fresh review scored 12/12. [Evidence](../../evidence/F21/README.md).
- Next: F22 Account settings and leaving.

### 2026-12-29: F22 Account settings and leaving
- Customers can update account details, confirm an email change, export their data and delete their workspace.
- Verified email confirmation and old-address notice, password change and reset, workspace-owned JSON export, and cancellation before deletion.
- Verified provider failure leaves the workspace intact, old capabilities stop, Auth deletion retries, late sign-in cannot recreate the workspace, and the customer can sign up again.
- 435 verification tests and 94 browser tests passed. Compared four captures and confirmed the payment-failure mutation. Fresh review scored 12/12. [Evidence](../../evidence/F22/README.md).
- Next: F23 Every state, phone and keyboard.

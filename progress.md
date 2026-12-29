# Progress

## Current verified state
- Start: `./init.sh`, then `pnpm dev` (site), `pnpm dev:worker`, `pnpm dev:checker`.
- Verify: `pnpm verify && pnpm e2e`.
- 17 of 25 features are passing. Next: F18 Slack and webhook alerts.
- Blocked: nothing.

## Waiting for Patrick
Nothing blocks the build. Before paid launch: the bracketed text, and a person to review the high-risk code (`HARNESS_SPEC.md`).

## Session log
Newest first. Keep the last three here; move older ones to `docs/history/progress.md`.

### 2026-12-29: F17 Jobs
- Customers can connect scheduled jobs, review their check-ins, and get an alert when a run is missed.
- `pnpm verify` passed 387 tests, builds and startup checks. `pnpm e2e` passed 84 browser tests.
- The fake ping endpoint met 200 ms with 1,001 jobs. The worker sent one opening and one recovery email and kept recording while alerts were paused.
- Reverting the early-window comparison made the boundary regression fail. The comparison was restored. Reviewed 12/12. See [F17 evidence](docs/evidence/F17/README.md) for screenshots and timings.
- Main CI exposed equal timestamps in an older watching fixture. The test now advances one millisecond before accepting the change and still checks the exact history order.
- Next: F18 Slack and webhook alerts.

### 2026-12-28: F16 Security header watching
- Customers can review six security headers, recheck them on demand, and opt in to one email for confirmed losses.
- `pnpm verify` passed 373 tests, builds and startup checks. `pnpm e2e` passed 82 browser tests.
- The fake worker confirmed one grouped issue for removal and weaker protection. Manual recheck updated the page and opt-in delivered one email after the default-off period.
- Removing the comparison for shorter HSTS made the regression test fail. The comparison was restored. Reviewed 12/12. See [F16 evidence](docs/evidence/F16/README.md) for six screen captures.
- Next: F17 Jobs.

### 2026-12-28: F15 Links watching
- Customers can choose pages and receive one daily digest for a site’s confirmed broken links and new destinations.
- `pnpm verify` passed 366 tests, builds and startup checks. `pnpm e2e` passed 80 browser tests.
- The local checker found a broken file and changed destination. The worker grouped them into one digest and kept the previous results after the source page failed.
- Removing the ten-minute delay made the boundary test fail. The delay was restored. Reviewed 12/12. See [F15 evidence](docs/evidence/F15/README.md) for the ten screen captures.
- Next: F16 Security header watching.

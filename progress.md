# Progress

## Current verified state
- Start: `./init.sh`, then `pnpm dev` (site), `pnpm dev:worker`, `pnpm dev:checker`.
- Verify: `pnpm verify && pnpm e2e`.
- 19 of 25 features are passing. Next: F20 Form tests.
- Blocked: nothing.

## Waiting for Patrick
Nothing blocks the build. Before paid launch: the bracketed text, and a person to review the high-risk code (`HARNESS_SPEC.md`).

## Session log
Newest first. Keep the last three here; move older ones to `docs/history/progress.md`.

### 2026-12-29: F19 Prove you control a site
- Customers can prove site ownership with DNS or an HTTPS file and see proof status in Account.
- `pnpm verify` passed 405 tests, builds and startup checks. `pnpm e2e` passed 88 browser tests.
- The worker found a proof, emailed the owner and kept their proof active until two weekly misses. The opposite workspace kept its separately proved status.
- Removing the parent TXT lookup made the regression fail. The lookup was restored. Reviewed 12/12. See [F19 evidence](docs/evidence/F19/README.md) for six screen captures.
- Next: F20 Form tests.

### 2026-12-29: F18 Slack and webhook alerts
- Watch customers can send alerts to Slack or a signed webhook, with independent delivery retries and visible failures.
- `pnpm verify` passed 393 tests, builds and startup checks. `pnpm e2e` passed 86 browser tests.
- The fake Slack installation, selected channel, test, revocation and email fallback passed. The checker sent the signed JSON, refused private addresses and left email delivery independent.
- Removing cancellation of an unsent opening made the recovery regression fail. The cancellation was restored. Reviewed 12/12. See [F18 evidence](docs/evidence/F18/README.md) for six screen captures.
- Next: F19 Prove you control a site.

### 2026-12-29: F17 Jobs
- Customers can connect scheduled jobs, review their check-ins, and get an alert when a run is missed.
- `pnpm verify` passed 387 tests, builds and startup checks. `pnpm e2e` passed 84 browser tests.
- The fake ping endpoint met 200 ms with 1,001 jobs. The worker sent one opening and one recovery email and kept recording while alerts were paused.
- Reverting the early-window comparison made the boundary regression fail. The comparison was restored. Reviewed 12/12. See [F17 evidence](docs/evidence/F17/README.md) for screenshots and timings.
- Main CI exposed equal timestamps in an older watching fixture. The test now advances one millisecond before accepting the change and still checks the exact history order.
- Next: F18 Slack and webhook alerts.

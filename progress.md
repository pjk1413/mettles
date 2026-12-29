# Progress

## Current verified state
- Start: `./init.sh`, then `pnpm dev` (site), `pnpm dev:worker`, `pnpm dev:checker`.
- Verify: `pnpm verify && pnpm e2e`.
- 14 of 25 features are passing. Next: F15 Links watching.
- Blocked: nothing.

## Waiting for Patrick
Nothing blocks the build. Before paid launch: the bracketed text, and a person to review the high-risk code (`HARNESS_SPEC.md`).

## Session log
Newest first. Keep the last three here; move older ones to `docs/history/progress.md`.

### 2026-12-28: F14 Email alerts
- Confirmed recipients get grouped alerts and recoveries. Quiet hours, email actions, retries, and outage safeguards are in place.
- `pnpm verify` passed 359 tests, builds and startup checks. `pnpm e2e` passed 78 browser tests.
- Fake delivery verified one digest for 40 sites per recipient, quiet-hours release through a clock change, and no duplicate after a mid-send crash. Removing the quiet hold made the controlled test fail. The hold was restored.
- Reviewed 12/12. Verification and eight screen captures are in [F14 evidence](docs/evidence/F14/README.md).
- Next: F15 Links watching.

### 2026-12-28: F13 To fix and site pages
- To fix groups confirmed issues by urgency, and site pages show repairs, history, and monitoring settings.
- `pnpm verify` passed 347 tests, builds and startup checks. `pnpm e2e` passed 76 browser tests.
- The browser changed and restored an MX record through the local checker and worker, followed the issue from To fix, and saw its recovery. Removing the one-minute limit made the concurrent recheck test fail. The limit was restored.
- Reviewed 12/12. Verification and twelve screen captures are in [F13 evidence](docs/evidence/F13/README.md).
- Next: F14 Email alerts.

### 2026-12-28: F12 Watching
- Scheduled checks confirm changes, track recovery and certificate reminders, and retain history to the plan’s limit.
- `pnpm verify` passed 338 tests, builds and startup checks. `pnpm e2e` passed 72 browser tests.
- The local worker reached the fixture checker through the authenticated tick. Removing SKIP LOCKED made the lock regression fail, and the clause was restored.
- Reviewed 12/12. See [F12 evidence](docs/evidence/F12/README.md) for the fixture cases and lease checks.
- Next: F13 To fix and site pages.

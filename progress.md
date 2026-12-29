# Progress

## Current verified state
- Start: `./init.sh`, then `pnpm dev` (site), `pnpm dev:worker`, `pnpm dev:checker`.
- Verify: `pnpm verify && pnpm e2e`.
- 12 of 25 features are passing. Next: F13 To fix and site pages.
- Blocked: nothing.

## Waiting for Patrick
Nothing blocks the build. Before paid launch: the bracketed text, and a person to review the high-risk code (`HARNESS_SPEC.md`).

## Session log
Newest first. Keep the last three here; move older ones to `docs/history/progress.md`.

### 2026-12-28: F12 Watching
- Scheduled checks confirm changes, track recovery and certificate reminders, and retain history to the plan’s limit.
- `pnpm verify` passed 338 tests, builds and startup checks. `pnpm e2e` passed 72 browser tests.
- The local worker reached the fixture checker through the authenticated tick. Removing SKIP LOCKED made the lock regression fail, and the clause was restored.
- Reviewed 12/12. See [F12 evidence](docs/evidence/F12/README.md) for the fixture cases and lease checks.
- Next: F13 To fix and site pages.

### 2026-12-28: F11 Sites
- Workspaces can add, search and remove sites, with plan limits and a private site list.
- Fresh `./init.sh` passed `pnpm verify` with 317 tests. `pnpm e2e` passed 72 browser tests.
- The overflow and missing-route tests failed with their respective checks temporarily removed. Both checks were restored.
- Reviewed 12/12. Verification and ten screen captures are in [F11 evidence](docs/evidence/F11/README.md).
- Next: F12 Watching.

### 2026-12-28: F10 Plans and payment
- One workspace per user, with provider-confirmed Watch plans, Billing, and payment recovery.
- `./init.sh` ran `pnpm verify` (312 tests, builds, startup checks). `pnpm e2e` passed (64 tests).
- Stripe webhook tests reconciled all 24 delivery orders. Billing observed the paid term and the three-day grace period.
- A limit mutation admitted all 20 requests and failed the concurrency test. See [F10 evidence](docs/evidence/F10/README.md) for the browser journey and screenshots.
- Next: F11 Sites.

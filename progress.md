# Progress

## Current verified state
- Start: `./init.sh`, then `pnpm dev` (site), `pnpm dev:worker`, `pnpm dev:checker`.
- Verify: `pnpm verify && pnpm e2e`.
- 6 of 25 features are passing. Next: F07 Results and fixes.
- Blocked: nothing.

## Waiting for Patrick
Nothing blocks the build. Before paid launch: the bracketed text, and a person to review the high-risk code (`HARNESS_SPEC.md`).

## Session log
Newest first. Keep the last three here; move older ones to `docs/history/progress.md`.

### 2026-12-28: F06 Run a free check
- Visitors can run and share the four free checks, and the worker finishes abandoned results.
- `pnpm verify` passed (283 tests, builds and startup checks). `pnpm e2e` passed (28 tests).
- The stale-lease test detected a missing attempt fence. See [F06 evidence](docs/evidence/F06/README.md) for both viewport sizes and browser journeys.
- Next: F07 Results and fixes.

### 2026-12-28: F05 Links and security headers checks
- The checker returns Links and Security findings from guarded requests.
- `pnpm verify` passed (271 tests, builds and startup checks). `pnpm e2e` passed (14 tests).
- The shared redirect fixture detected a third concurrent request when the limit was raised. See [F05 evidence](docs/evidence/F05/README.md).
- Next: F06 Run a free check.

### 2026-12-28: F04 Domain check
- The checker returns domain findings and the record, certificate, and redirect values Watch will compare.
- `pnpm verify` passed (243 tests, builds and startup checks). `pnpm e2e` passed (14 tests).
- The five-day certificate test caught a reduced problem threshold. See [F04 evidence](docs/evidence/F04/README.md).
- Next: F05 Links and security headers checks.

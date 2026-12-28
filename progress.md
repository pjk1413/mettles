# Progress

## Current verified state
- Start: `./init.sh`, then `pnpm dev` (site), `pnpm dev:worker`, `pnpm dev:checker`.
- Verify: `pnpm verify && pnpm e2e`.
- 5 of 25 features are passing. Next: F06 Run a free check.
- Blocked: nothing.

## Waiting for Patrick
Nothing blocks the build. Before paid launch: the bracketed text, and a person to review the high-risk code (`HARNESS_SPEC.md`).

## Session log
Newest first. Keep the last three here; move older ones to `docs/history/progress.md`.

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

### 2026-12-28: F03 Mail check
- The checker returns SPF, MX, DMARC and DKIM findings with record parts.
- `pnpm verify` passed (198 tests, builds and startup checks). `pnpm e2e` passed (14 tests).
- The 11-lookup test caught a raised limit. See [F03 evidence](docs/evidence/F03/README.md) for the rule cases and per-lookup DNS failures.
- Next: F04 Domain check.

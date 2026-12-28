# Progress

## Current verified state
- Start: `./init.sh`, then `pnpm dev` (site), `pnpm dev:worker`, `pnpm dev:checker`.
- Verify: `pnpm verify && pnpm e2e`.
- 4 of 25 features are passing. Next: F05 Links and security headers checks.
- Blocked: nothing.

## Waiting for Patrick
Nothing blocks the build. Before paid launch: the bracketed text, and a person to review the high-risk code (`HARNESS_SPEC.md`).

## Session log
Newest first. Keep the last three here; move older ones to `docs/history/progress.md`.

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

### 2026-12-28: F02 Safe lookups and the fixture internet
- Added DNS, HTTP and TLS transports that validate targets before connecting, and loopback fixtures for network tests.
- `pnpm verify`: 96 tests passed, including the production checker probe. `pnpm e2e`: 14 passed. [Evidence](docs/evidence/F02/README.md) records the network limits, cleanup, and mutation.
- Next: F03.

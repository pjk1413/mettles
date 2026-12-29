# Progress

## Current verified state
- Start: `./init.sh`, then `pnpm dev` (site), `pnpm dev:worker`, `pnpm dev:checker`.
- Verify: `pnpm verify && pnpm e2e`.
- 9 of 25 features are passing. Next: F10 Plans and payment.
- Blocked: nothing.

## Waiting for Patrick
Nothing blocks the build. Before paid launch: the bracketed text, and a person to review the high-risk code (`HARNESS_SPEC.md`).

## Session log
Newest first. Keep the last three here; move older ones to `docs/history/progress.md`.

### 2026-12-28: F09 Accounts
- Accounts support signup, email confirmation, sign-in, password reset and sign-out. The worker retries emails through the outbox.
- `pnpm verify` passed (299 tests, builds and startup checks). `pnpm e2e` passed (58 tests).
- A verified fake account signed in across both signup modes. The browser checked the Origin and rejected the old cookie after reset.
- Removing session revocation made the reset test fail. See [F09 evidence](docs/evidence/F09/README.md) for screenshots and adapter and outbox checks.
- Next: F10 Plans and payment.

### 2026-12-28: F08 Mail guides and search
- The four mail guides open free Mail results, and the public pages have canonical metadata, a sitemap, and crawl rules.
- `pnpm verify` passed (286 tests, builds and startup checks). `pnpm e2e` passed (48 tests).
- After correcting the first Linux CI layout shift, local throttled phone LCP was at most 1,148 ms on home and 744 ms on the DMARC guide. CLS was 0.0000 on both.
- Removing the result crawler exclusion failed the metadata test. See [F08 evidence](docs/evidence/F08/README.md) for all screenshots and browser checks.
- Next: F09 Accounts.

### 2026-12-28: F07 Results and fixes
- The four result pages explain findings, show suggested values, and support fresh rechecks and saved DKIM selectors.
- `pnpm verify` passed (286 tests, builds and startup checks). `pnpm e2e` passed (34 tests).
- The recheck test detected removal of the lease revision check. See [F07 evidence](docs/evidence/F07/README.md) for browser journeys and screenshots.
- Next: F08 Mail guides and search.

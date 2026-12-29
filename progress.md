# Progress

## Current verified state
- Start: `./init.sh`, then `pnpm dev` (site), `pnpm dev:worker`, `pnpm dev:checker`.
- Verify: `pnpm verify && pnpm e2e`.
- 16 of 25 features are passing. Next: F17 Jobs.
- Blocked: nothing.

## Waiting for Patrick
Nothing blocks the build. Before paid launch: the bracketed text, and a person to review the high-risk code (`HARNESS_SPEC.md`).

## Session log
Newest first. Keep the last three here; move older ones to `docs/history/progress.md`.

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

### 2026-12-28: F14 Email alerts
- Confirmed recipients get grouped alerts and recoveries. Quiet hours, email actions, retries, and outage safeguards are in place.
- `pnpm verify` passed 359 tests, builds and startup checks. `pnpm e2e` passed 78 browser tests.
- Fake delivery verified one digest for 40 sites per recipient, quiet-hours release through a clock change, and no duplicate after a mid-send crash. Removing the quiet hold made the controlled test fail. The hold was restored.
- Reviewed 12/12. Verification and eight screen captures are in [F14 evidence](docs/evidence/F14/README.md).
- Next: F15 Links watching.

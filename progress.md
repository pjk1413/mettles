# Progress

## Current verified state
- Start: `./init.sh`, then `pnpm dev` (site), `pnpm dev:worker`, `pnpm dev:checker`.
- Verify: `pnpm verify && pnpm e2e`.
- 25 of 25 features are passing.
- Blocked: nothing.

## Waiting for Patrick
Patrick owns production deployment, DNS and provider setup. Before paid launch, finish the bracketed text and record the human review of high-risk code.

## Session log
Newest first. Keep the last three here; move older ones to `docs/history/progress.md`.

### 2026-12-29: F25 Final acceptance
- Final acceptance covers all 21 product promises and the complete customer journey.
- The M01–M21 index names the exact tests. The phone and desktop journey covers a free check, signup, fake payment, five sites, all eight alerts and recovery, a shared one-site report, cancellation and deletion.
- A fresh review found product issues in job history, forms, links, recipient opt-out, paused alerts and Slack retry. The corrections have regression tests. Final technical review: 8/8. All 10 planted faults were caught.
- The clean-clone run passed ./init.sh, pnpm verify with 448 tests and 78 startup refusals, and pnpm e2e with 106 tests. See `docs/evidence/F25/README.md`.
- The clean clone and full candidate CI passed.

### 2026-12-29: F24 Ready to deploy
- Deployment images, production startup guards and local recovery rehearsals are verified.
- All three production images built and ran as non-root in CI, with an isolated PostgreSQL database and stub identity. The checker image contains no database code or address.
- Verified the deployment and operations instructions. Local restore matched all 40 tables, and the rebuilt F23 release worked with the newest migrations.
- 435 verification tests, 78 named production startup refusal checks, and 102 browser tests passed. The paid-start mutation was caught. Gitleaks and the production dependency audit were clean with two documented fixture fingerprint exclusions. Fresh review scored 12/12. See `docs/evidence/F24/README.md`.
- Next: F25 Final acceptance.

### 2026-12-29: F23 Every state, phone and keyboard
- Audited all implemented pages at three widths and verified the main keyboard journeys and approved states.
- Audited 52 page patterns and 65 instances at 320, 390 and 1280 px. Fixed long-name wrapping, undersized targets, and inaccessible labels and landmarks.
- Keyboard journeys and every approved state have browser proof. Compared 138 captures for all 69 screens.
- 435 verification tests and 102 browser tests passed. The table-header mutation was caught by axe. Fresh review scored 12/12. [Evidence](../../evidence/F23/README.md).
- Next: F24 Ready to deploy.

## Handoff for Patrick

- All 25 features are passing. The free tools, Watch, alerts, client reports, billing, account export and deletion are covered in the [acceptance evidence](docs/evidence/F25/acceptance.md).
- There are no blocked features. Start locally with `./init.sh`, then run `pnpm dev`, `pnpm dev:worker` and `pnpm dev:checker`. Open [local Mettles](http://localhost:3100), enter `alpha.example` and try the Mail and Domain tabs. The first paid walkthrough is the [customer journey spec](tests/e2e/F25-journey.spec.ts), which can also run headfully with `pnpm e2e tests/e2e/F25-journey.spec.ts --project=desktop --headed` after a build.
- Patrick owns the [deployment checklist](docs/DEPLOY.md), including provider accounts, DNS, secrets, budget and the live ingress check. Before opening paid signup, fill the approved bracketed text, record the human high-risk review and set the paid launch flags. The [operations runbook](docs/OPERATIONS.md) has the stop, rollback, restore and deletion procedures.

# Progress

## Current verified state
- Start: `./init.sh`, then `pnpm dev` (site), `pnpm dev:worker`, `pnpm dev:checker`.
- Verify: `pnpm verify && pnpm e2e`.
- 24 of 25 features are passing. Next: F25 Final acceptance.
- Blocked: nothing.

## Waiting for Patrick
Nothing blocks the build. Before paid launch: the bracketed text, and a person to review the high-risk code (`HARNESS_SPEC.md`).

## Session log
Newest first. Keep the last three here; move older ones to `docs/history/progress.md`.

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

### 2026-12-29: F22 Account settings and leaving
- Customers can update account details, confirm an email change, export their data and delete their workspace.
- Verified email confirmation and old-address notice, password change and reset, workspace-owned JSON export, and cancellation before deletion.
- Verified provider failure leaves the workspace intact, old capabilities stop, Auth deletion retries, late sign-in cannot recreate the workspace, and the customer can sign up again.
- 435 verification tests and 94 browser tests passed. Compared four captures and confirmed the payment-failure mutation. Fresh review scored 12/12. [Evidence](../../evidence/F22/README.md).
- Next: F23 Every state, phone and keyboard.

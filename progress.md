# Progress

## Current verified state
- Start: `./init.sh`, then `pnpm dev` (site), `pnpm dev:worker`, `pnpm dev:checker`.
- Verify: `pnpm verify && pnpm e2e`.
- 23 of 25 features are passing. Next: F24 Ready to deploy.
- Blocked: nothing.

## Waiting for Patrick
Nothing blocks the build. Before paid launch: the bracketed text, and a person to review the high-risk code (`HARNESS_SPEC.md`).

## Session log
Newest first. Keep the last three here; move older ones to `docs/history/progress.md`.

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

### 2026-12-29: F21 Client reports
- Agency workspaces can share and revoke a private-by-link client report for one site.
- Created, copied, opened, cancelled revocation and revoked from the Reports page. Verified same public 404 for revocation, a wrong key, site removal and downgrade.
- 428 verification tests and 92 browser tests passed. Compared six screen captures and inspected the 24 printed table rows on both paper sizes.
- Mutation verified the public Agency gate. Fresh review scored 12/12. [Evidence](../../evidence/F21/README.md).
- Next: F22 Account settings and leaving.

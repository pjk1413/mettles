# Progress

## Current verified state
- Start: `./init.sh`, then `pnpm dev` (site), `pnpm dev:worker`, `pnpm dev:checker`.
- Verify: `pnpm verify && pnpm e2e`.
- 22 of 25 features are passing. Next: F23 Every state, phone and keyboard.
- Blocked: nothing.

## Waiting for Patrick
Nothing blocks the build. Before paid launch: the bracketed text, and a person to review the high-risk code (`HARNESS_SPEC.md`).

## Session log
Newest first. Keep the last three here; move older ones to `docs/history/progress.md`.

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

### 2026-12-29: F20 Form tests
- Proved sites can send daily marked test leads, show delivery history, and alert after two missed leads.
- Verified HTML compatibility, the proof gate, signed mail, the confirmation retry and recovery, and a lost send acknowledgement.
- 424 verification tests and 90 browser tests passed. Compared 14 captures with the approved designs.
- Mutation verified the arrival deadline. Fresh review scored 12/12. [Evidence](../../evidence/F20/README.md).
- Next: F21 Client reports.

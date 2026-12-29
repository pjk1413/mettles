# Progress

## Current verified state
- Start: `./init.sh`, then `pnpm dev` (site), `pnpm dev:worker`, `pnpm dev:checker`.
- Verify: `pnpm verify && pnpm e2e`.
- 20 of 25 features are passing. Next: F21 Client reports.
- Blocked: nothing.

## Waiting for Patrick
Nothing blocks the build. Before paid launch: the bracketed text, and a person to review the high-risk code (`HARNESS_SPEC.md`).

## Session log
Newest first. Keep the last three here; move older ones to `docs/history/progress.md`.

### 2026-12-29: F20 Form tests
- Proved sites can send daily marked test leads, show delivery history, and alert after two missed leads.
- Verified HTML compatibility, the proof gate, signed mail, the confirmation retry and recovery, and a lost send acknowledgement.
- 424 verification tests and 90 browser tests passed. Compared 14 captures with the approved designs.
- Mutation verified the arrival deadline. Fresh review scored 12/12. [Evidence](../../evidence/F20/README.md).
- Next: F21 Client reports.

### 2026-12-29: F19 Prove you control a site
- Customers can prove site ownership with DNS or an HTTPS file and see proof status in Account.
- `pnpm verify` passed 405 tests, builds and startup checks. `pnpm e2e` passed 88 browser tests.
- The worker found a proof, emailed the owner and kept their proof active until two weekly misses. The opposite workspace kept its separately proved status.
- Removing the parent TXT lookup made the regression fail. The lookup was restored. Reviewed 12/12. See [F19 evidence](docs/evidence/F19/README.md) for six screen captures.
- Next: F20 Form tests.

### 2026-12-29: F18 Slack and webhook alerts
- Watch customers can send alerts to Slack or a signed webhook, with independent delivery retries and visible failures.
- `pnpm verify` passed 393 tests, builds and startup checks. `pnpm e2e` passed 86 browser tests.
- The fake Slack installation, selected channel, test, revocation and email fallback passed. The checker sent the signed JSON, refused private addresses and left email delivery independent.
- Removing cancellation of an unsent opening made the recovery regression fail. The cancellation was restored. Reviewed 12/12. See [F18 evidence](docs/evidence/F18/README.md) for six screen captures.
- Next: F19 Prove you control a site.

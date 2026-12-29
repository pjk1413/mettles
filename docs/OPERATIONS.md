# Operate Mettles

## Check service health

Watch the public web health endpoint `/api/health`, the worker's private `/health`, and the checker's private `/health`. Web and worker health include a database probe. Checker health tells you whether the process can serve. Watch Cloud Scheduler's five-minute tick for repeated failures or a gap longer than two schedules. Investigate worker `tick_failed`, `watch_availability_suspect` and provider delivery failures. The suspect signal means a widespread outage paused the usual automatic alerts. Watch provider delivery and webhook dashboards, database usage and backup status, and the deployment budget. Use timestamps, counts and error codes in incident notes. Keep email addresses, URLs containing tokens, and raw webhook bodies out of logs.

In a local checkout with a build and fake services, this browser test probes all three health endpoints.

```sh
pnpm exec playwright test tests/e2e/foundation.spec.ts --grep 'all three services are healthy'
```

## Pause and resume free checks

Use `pnpm switch free-checks off` to pause and `pnpm switch free-checks on` to resume, with the intended database configuration loaded securely. The shared switch takes effect across revisions while existing result links continue to work. This paired local test executes both commands and verifies both public behaviors using the test database.

```sh
pnpm exec playwright test tests/e2e/F06-free-checks.spec.ts
```

## Roll back a revision

1. Look up the last working commit, image digests and Cloud Run revision names. Keep the earlier service identities, secret versions and service URLs accessible to those revisions. Pause Scheduler if a worker issue could repeat during the change.
2. Verify schema compatibility before switching traffic. The rehearsal builds the last pre-deployment-check release by default. You can pass the commit SHA of any earlier release to test it with the current migrations.
3. In Cloud Run, route traffic to the previous compatible checker, worker and web revisions. Leave the newer schema in place. Verify their health, run a free check, confirm one tick and resume Scheduler. If schema compatibility failed, keep writes paused and use the restore procedure. [Cloud Run rollback](https://docs.cloud.google.com/run/docs/rollouts-rollbacks-traffic-migration)

```sh
node tools/verify-rollback.mjs
```

## Restore from backup

1. Agree on the recovery point and downtime. Pause Scheduler and put the public service into maintenance before changing the database. Preserve the current database and identify any writes made after the backup, including pending Auth removals. Keep backups and access restricted.
2. Restore to a new isolated target with the application database and matching Auth. Reconcile deletions made since the recovery point before reopening, then check migrations, row counts, account links and health. Use the matching encryption key from the backed-up environment. Keep outbound mail, alerts and billing disabled during validation. [Supabase database backups](https://supabase.com/docs/guides/platform/backups)
3. Point the healthy web and worker revisions at the verified target and update the corresponding Auth settings. Check public and customer journeys before resuming ticks. Retain the previous database under the approved backup retention policy.

The local rehearsal takes a consistent PostgreSQL snapshot, restores into a new database in a private cluster, and compares every table. It removes the rehearsal cluster when done.

```sh
node tools/verify-restore.mjs
```

## Handle a deletion request

1. Send the account owner to Settings, Account, then Delete account. The owner confirms with their password. For a support request, verify the owner through the signed-in channel before discussing data. A locked-out user can use the reset flow and then the same deletion procedure. Offer the account export before deleting if requested.
2. Check the cancellation and deletion result. A cancellation failure leaves the account in place so the owner can retry. A retryable removal in the Auth provider is queued after the application data is removed. Monitor the queue until it clears and investigate recurring failures. Scope any manual follow-up to the verified workspace and let Patrick handle production provider records.
3. Tell the owner what happened and explain remaining invoice records or backups under the published retention policy. Track any later restore against completed deletion requests. Avoid promising a retention period until Patrick has filled the approved privacy wording.

The local exit test exercises export, cancellation failure, deletion and the resulting access restrictions. It uses fake billing, Auth and email.

```sh
pnpm exec playwright test tests/e2e/F22-account-exit.spec.ts
```

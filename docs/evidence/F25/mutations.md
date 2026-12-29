# Planted faults

`node tools/plant-faults.mjs` copies the tracked source into a disposable directory and uses only the local `mettles_test` database and fake services. It runs one named passing test, applies a single source change, requires that same test to fail an assertion, and restores the file before trying the next change. The disposable directory is removed at the end. Run the exercise serially with other test commands because Vitest resets the local test database.

| Fault | Test that catches it |
|---|---|
| DKIM reports a pass without a selector | [Does not make a DKIM lookup without a selector](../../../packages/checks/src/mail/mail.test.ts) |
| A timed-out DKIM lookup is treated as a failure | [Reports DKIM unknown for a timed-out selector lookup](../../../packages/checks/src/mail/mail.test.ts) |
| Link changes confirm before the second-look interval | [Needs ten minutes to confirm each problem](../../../packages/core/src/link-pages/service.test.ts) |
| The Solo site cap allows a sixth site | [Fits a whole batch or none](../../../packages/core/src/sites/service.test.ts) |
| Watching remains active at the payment expiry boundary | [Keeps watching for three days, resumes on payment and honors cancellation](../../../packages/core/src/billing/service.test.ts) |
| The job worker overlooks a due time exactly at the grace boundary | [Waits for a first ping and the grace deadline](../../../packages/core/src/jobs/service.test.ts) |
| The second form attempt runs too early | [Retries a rejected submission after 15 minutes](../../../packages/core/src/forms/service.test.ts) |
| An expected link immediately loses the Undo action | [Undoes a moved link from Recent changes for 30 days](../../../packages/core/src/link-pages/service.test.ts) |
| A failed email retries before its first backoff finishes | [Leases one message across workers and retries with increasing waits](../../../packages/core/src/outbox/service.test.ts) |
| The public domain limit admits a thirty-first check | [Admits 30 domain checks per hour across visitors](../../../packages/core/src/limits/service.test.ts) |

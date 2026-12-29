# F25 acceptance evidence

The [named test index](../../../tests/acceptance/README.md) links each promise to its exact existing or added test. This matrix records what the proof checks and where to find detailed results.

| Promise | Proof |
|---|---|
| M01 Mail findings | Labeled expected findings for normal, broken and unusual records, including the DNS lookup sequence. [Mail evidence](../F03/README.md) |
| M02 Unknown results | Both timeout and DNS failure remain unknown across every Mail lookup. An unavailable link page preserves the last completed rows and shows unknown on the site and public report. [Named tests](../../../tests/acceptance/README.md) |
| M03 DKIM selector | Absence of a selector returns `not_checked` and sends no DKIM lookup. Entering a selector through the browser enables it. [Results evidence](../F07/README.md) |
| M04 Watch signals | Mail and DNS records, certificate dates and mismatches, redirect host/path/hops, and availability errors each have seeded integration cases. Recipient handling and actual delivery are checked in the alert tests. [Monitoring](../F12/README.md) · [Email alerts](../F14/README.md) |
| M05 Confirmation and recovery | A transient or unknown change sends no opening notice. A confirmed change creates one issue, and a later baseline match closes it. [Monitoring](../F12/README.md) |
| M06 Repeat scheduler tick | Concurrent leases, stale holders and repeat checks preserve a single current issue and one message per confirmed recipient. [Monitoring](../F12/README.md) · [Email alerts](../F14/README.md) |
| M07 Workspace separation | Named route and API inventory covers unauthorized reads and mutations and compares missing-resource responses. Database tables enforce row-level security with zero public policies. [Sites](../F11/README.md) · [Named tests](../../../tests/acceptance/README.md) |
| M08 Network isolation | Synthetic fixture targets, mixed DNS answers, redirect destinations and DNS changes exercise the real checker guard with local networking. [Network evidence](../F02/README.md) |
| M09 Plan limits | Concurrent additions honor one remaining slot. A six-site Solo batch leaves the workspace untouched. The fake checkout reports the provider-granted plan even when the browser submits a different one. [Billing](../F10/README.md) · [Sites](../F11/README.md) |
| M10 Billing access | Provider success, failure, events out of order and repeated events converge on the saved subscription. Grace and cancellation boundaries control access. Queued Watch email stops at payment pause. [Billing](../F10/README.md) · [Named tests](../../../tests/acceptance/README.md) |
| M11 Account lifecycle | Paid-fake sign-up, consent links, password reset, account deletion and capability revocation run without provider accounts. [Accounts](../F09/README.md) · [Exit](../F22/README.md) |
| M12 Report scope and revocation | The signed-out client sees one site's report. Revocation, downgrade and site removal return the same report unavailable state. [Reports](../F21/README.md) |
| M13 Phone, desktop and keyboard | F23 checked 52 patterns at 320, 390 and 1280 px, with axe and the main keyboard journeys. Screens and the matrix cover the implemented states. [Responsive and accessibility evidence](../F23/README.md) |
| M14 Lifecycle states | Existing browser pages render empty, loading, failure, usage-limit and payment-pause states. [States evidence](../F23/states.md) |
| M15 Secret handling | Repository and browser bundle scans, redacted configuration handling and 78 production refusals. [Secret checks](#m15-secret-checks) |
| M16 Recovery | The snapshot comparison restores all 40 tables. The previous release runs with current database migrations and handles a real fixture write. [F24 recovery evidence](../F24/README.md) |
| M17 Check-only billing | Checkout, portal, plan switching and fake payment completion refuse paid actions when paid signup is off. [Billing evidence](../F10/README.md) |
| M18 Link status | Missing, moved and refused links have distinct statuses. Only confirmed missing and moved links create the digest. Failed source reads keep history, and expected moved links can be undone from Recent changes. [Links evidence](../F15/README.md) · [Named tests](../../../tests/acceptance/README.md) |
| M19 Job status | A correct check-in keeps alerts quiet. An outstanding late run alerts once, and a guessed address does nothing. A late ping that beats the worker sweep records the late run in history without an outdated notice. [Jobs evidence](../F17/README.md) · [Named tests](../../../tests/acceptance/README.md) |
| M20 Proof and incoming leads | Saving a form alone sends no active test. Receipt matching verifies the address, signed provider event, test key and arrival window. Rejected submissions retry after 15 minutes. A timely webhook can correct an individual attempt after its deadline, including while a newer attempt remains active. [Forms evidence](../F20/README.md) · [Named tests](../../../tests/acceptance/README.md) |
| M21 Integrations | Slack known rejections retry with backoff. If delivery cannot be confirmed, Connect shows the uncertainty and the worker leaves that Slack post alone. Webhook retries carry the same event ID and payload, and each attempt repeats the network guard. [Integrations evidence](../F18/README.md) · [Slack response semantics](https://docs.slack.dev/reference/methods/chat.postMessage/) |

## M15 secret checks

Gitleaks scans use full redaction. The [F24 scanner exclusions](../F24/fixture-fingerprints.txt) identify the exact known loopback TLS and public DKIM fixture findings. A scan of the production static browser assets found no leaks. An additional string check found none of the server-only database, session-key, Resend, Supabase, Stripe, Slack, checker or scheduler setting names in client JavaScript. The production startup tests require setting names in errors and exercise the checker with DNS disabled. The existing redacted logging, owner export and provider encryption checks cover the structured logs and the places the application handles secret material. [F24 evidence](../F24/README.md)

## Long customer journey

[The F25 browser spec](../../../tests/e2e/F25-journey.spec.ts) runs a public check then creates an account, verifies the email, buys Agency using fake Checkout and adds five sites. It configures email including security notices. Real fixture traffic establishes the link, proved form and job baselines. The test changes mail, a redirect, availability, the certificate, a file link, security headers, form submission and the job check-in. It asserts eight precisely matched opening emails, confirms recovery, opens the one-site report in a signed-out browser, schedules cancellation and deletes the account. The old ping and report return 404 after deletion, and the workspace has no monitors.

## Independent product review

A fresh read-only reviewer started from the committed product and scored it 8/12. Its findings and regression proofs were:

| Finding | Resolution checked by |
|---|---|
| A delayed worker sweep could lose a late job run | Jobs tests retain the exact missed and check-in timestamps and the latest 14 overdue runs. They check that the next outstanding late run still alerts once. |
| A rejected form submission skipped the short retry | The checker distinguishes a received rejection from unavailable traffic. The forms tests verify the 15-minute retry and one alert for two misses, with factual submission wording. |
| A timely received lead could lose to its timer | The form tests deliver the same signed receipt before or during the queued retry. It corrects its own attempt in both cases while the second attempt's status remains independent. The issue still requires two actual misses. |
| A failed link page still appeared healthy in summaries | The F25 browser regression checks the site and signed public report after the source page fails, while preserving its last completed rows. |
| A moved link marked expected lacked an Undo | The links tests check that the action restores the previous destination, reopens the issue, is workspace scoped, supersedes the old action after another decision and expires at 30 days. |
| A secondary job or form alert recipient could not opt out without an account | Both opening and fixed emails carry the existing recipient-scoped stop link. The jobs test stops one recipient without affecting another. |
| A queued Watch email could reach a paused customer | The outbox test simulates a failed attempt across payment expiry, confirms no retry on pause and confirms normal delivery again after payment. |
| Slack acknowledgement loss lacked duplicate protection | The Slack loopback tests cover a known rejection then retry, an accepted post with its response dropped, an interrupted lease, and an accepted post followed by a failed receipt write. They verify one post per delivery. |

Final verification, mutation evidence and main CI are recorded in the [F25 release notes](README.md).

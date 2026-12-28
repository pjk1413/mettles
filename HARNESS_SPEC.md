# Harness spec: Mettles

Mode: **New**. A harness repo for the Codex desktop app on Patrick's Mac mini, worked through with one `/goal`. It follows the Concourse C harness. Scope, prices, designs and stack were approved by Patrick on December 18 and 27, 2026.

## Product
See `docs/product/PRODUCT.md`. In one line: free checks for mail, domain, links and security headers, and one subscription (Solo $12, Agency $49) that watches sites, forms and jobs and explains how to fix what breaks.

## Journeys
| # | Journey | Works when | Features |
|---|---|---|---|
| J1 | Check a site for free | A visitor types a domain, gets a summary in under a minute, follows a fix, and checks again | F01 to F08 |
| J2 | Start watching | Someone signs up, pays, pastes their client list, and every site is checked | F09 to F12 |
| J3 | Hear about it and fix it | A record changes, one email arrives, one click opens the fix, and a second email says it's fixed | F12 to F14 |
| J4 | Watch what matters most | Links, headers, jobs and contact forms are watched; alerts also reach Slack or a webhook | F15 to F20 |
| J5 | Show the client | An agency shares a read-only report and can turn it off | F21 |
| J6 | Leave cleanly | A customer downloads everything and deletes the account | F22 |
| J7 | Launch | Patrick deploys by following one page and can undo it | F23 to F25 |

## Acceptance list
F25 proves each of these.

| ID | Required result |
|---|---|
| M01 | Mail Check returns the expected findings for a labeled set of good, broken and unusual records |
| M02 | Timeouts and DNS errors show "couldn't check", never a failure or a pass |
| M03 | DKIM shows "not checked" when no selector was given |
| M04 | Each seeded change to DNS, mail records, certificate, redirect and availability creates one correct alert |
| M05 | A single passing failure creates no alert; a recovery closes the issue |
| M06 | Running the same scheduled check twice creates no duplicate alerts |
| M07 | Customer A cannot see or change customer B's sites, history, reports or billing |
| M08 | Requests to private, internal or cloud metadata addresses are blocked, including through redirects and changing DNS answers |
| M09 | Plan limits hold under simultaneous requests; editing the browser request cannot grant a plan |
| M10 | Payment success, failure, cancellation, and repeated or out-of-order events all end in the correct access |
| M11 | Signup, confirmation, reset and deletion work; deletion removes data and stops watching |
| M12 | Client report links can be turned off and show only their one site |
| M13 | Main pages work on phone and desktop, by keyboard, and meet WCAG 2.2 AA |
| M14 | Empty, loading, error, limit-reached and payment-failed states all exist |
| M15 | No secrets in source, logs or browser code; production refuses development settings |
| M16 | A backup is restored successfully, and a bad release is rolled back |
| M17 | With paid signup off, no route can start a charge |
| M18 | Broken, moved and refused links are told apart, and a refused one never raises an alert |
| M19 | An on-time job keeps quiet, a late one creates one alert, and a guessed address does nothing |
| M20 | No test lead is sent before control is proven, and "arrived" shows only when the matching lead was received |
| M21 | Slack and webhook alerts retry without duplicates and cannot reach private addresses |

## Topology and stack
| Part | Choice |
|---|---|
| Language | TypeScript, strict. Node 24 (22 works). pnpm workspaces |
| Web | Next.js, App Router |
| Worker, checker | Plain Node HTTP services, bundled with esbuild |
| Database | Postgres. Local: Homebrew `postgresql@17`. Production: Supabase |
| Data access | Drizzle with SQL migrations, zod at every edge |
| Sign-in | Supabase Auth behind an interface; fake locally |
| Email, payments, Slack | Resend, Stripe, Slack, each behind an interface; fakes locally |
| Hosting | Google Cloud Run. Patrick deploys; agents never hold cloud keys |

**Changed from the December 18 stack note, to match what worked on Concourse C:** Drizzle instead of plain SQL; Homebrew Postgres and fakes instead of a local Supabase; access checked in services, with row level security on and no policies as the second lock.

**Defaults assumed, for Patrick to change if he wants:** one person per workspace; free-check limits in F06; grace of 3 days after a failed payment; the certificate reminder at 30 days only for certificates issued for more than 100 days, because short ones renew themselves around then; security header alerts off at first; limits on forms, link pages and jobs as in `PRODUCT.md`.

## Harness level: Standard
`AGENTS.md` is the map. `feature_list.json` is the **only** task source. `progress.md` holds the verified state. `init.sh` sets up and verifies. Sensors are listed in `ARCHITECTURE.md`. A pre-commit hook runs the fast checks; GitHub Actions runs everything on each push. Skills are in `.agents/skills/`.

**Added since Concourse C:** `pnpm next`, so a session starts without reading the whole list; `pnpm check:locked`, so rules and steps can't drift; size limits on the session files, because Concourse C's `progress.md` passed 120 KB; its own ports and databases, so both can run on one Mac; one goal that never waits for a person.

## Workflow
- One `/goal` covers F01 to F25 in order (`docs/GOALS.md`).
- Commit straight to `main`, one commit per feature after its checks pass. A red CI is the next task.
- Blocked work is written down and passed over. Nothing in F01 to F25 needs a real account.
- After the run, Patrick has the result checked independently with tests the builder never saw.

## Before paid launch
A qualified person reviews sign-in and customer separation, payments, data deletion, the network guard and production secrets. Patrick fills in the bracketed text and has the legal pages approved.

## Open questions
- Who does that review.
- Support address, reply time, refund policy, legal wording, backup period.

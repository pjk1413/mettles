# Data model

A guide, not a contract: names may change as features land. Update this file in the same commit. Drizzle schemas are the truth. All times are UTC `timestamptz`. Ids are UUIDs. Deleting a site, job, form or workspace deletes what hangs off it.

| Domain | Tables | Notes | From |
|---|---|---|---|
| launch-list | launch_list | Exists | init |
| results | results, result_parts | Free checks. Key stored hashed. Signed issue time gives 410 after cleanup. One leased part per tool, with a revision that fences rechecks and a saved DKIM selector for Mail. Deleted after 30 days | F06 |
| limits | rate_limits, switches | Fixed windows by keyed hash, with expired counters purged by the worker. `free_checks` is the stop switch | F06 |
| accounts | users, sessions, email_links | `users.auth_id` is the Supabase user | F09 |
| outbox | messages | Every email, Slack and webhook message: kind, destination, payload, tries, next try, sent. A unique key stops duplicates | F09 |
| workspaces | workspaces | Name, time zone, owner. One per user | F10 |
| billing | subscriptions, billing_events | | F10 |
| sites | sites | Unique (workspace, domain). Paused, chosen checks, DKIM selector, DNS provider | F11 |
| watching | monitors, observations, baselines, issues, changes | A monitor is one thing checked on one site, with `next_at` and a lease. One open issue per monitor and kind | F12 |
| alerts | alert_settings, recipients, channels | | F14, F18 |
| links | link_pages, link_results | | F15 |
| jobs | jobs, check_ins | | F17 |
| proofs | site_proofs | | F19 |
| forms | forms, form_tests, inbound_messages | Inbound mail keeps only the key, time and match, not the body | F20 |
| reports | reports | Key stored hashed, plus an encrypted copy so "Copy link" works | F21 |

History is trimmed daily to the plan's length. Observations that match the one before only update its `last_seen`.

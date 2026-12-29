# Data model

A guide, not a contract: names may change as features land. Update this file in the same commit. Drizzle schemas are the truth. All times are UTC `timestamptz`. Ids are UUIDs. Deleting a site, job, form or workspace deletes what hangs off it.

| Domain | Tables | Notes | From |
|---|---|---|---|
| launch-list | launch_list | Exists | init |
| results | results, result_parts | Free checks. Key stored hashed. Signed issue time gives 410 after cleanup. One leased part per tool, with a revision that fences rechecks and a saved DKIM selector for Mail. Deleted after 30 days | F06 |
| limits | rate_limits, switches | Fixed windows by keyed hash, with expired counters purged by the worker. `free_checks` is the stop switch | F06 |
| accounts | users, sessions, email_links | `users.auth_id` is the Supabase user. Sessions and email links have hashed keys. The provider token is encrypted until the link is used or expires | F09 |
| outbox | messages | Every email, Slack and webhook message: kind, destination, encrypted payload, tries, next try, sent and expired times. A unique key and a lease stop duplicates. Payloads are cleared after sending or the retry window | F09 |
| fake Auth | fake_auth_users | Local Auth stand-in. Only the fake provider writes salted password digests and hashed one-use token keys here | F09 |
| workspaces | workspaces | Name, time zone, owner, payment customer and current checkout. One per user | F10 |
| billing | subscriptions, billing_events | Provider-confirmed access, paid term and grace period. Webhook event IDs are unique | F10 |
| fake payments | fake_checkouts | Local checkout, payment and receipt state. Only the fake provider accesses it | F10 |
| sites | sites | Unique (workspace, domain). Site pause, saved DKIM selector and manual recheck time. A site starts out waiting for its first check | F11 |
| watching | monitors, observations, baselines, issues, changes, watch_runs | A monitor schedules a group of readings on one site with `next_at`, last check time, an enable switch and a fenced lease. One open issue per monitor and signal, including grouped security header changes. Changes keep issue transitions and certificate milestones. Watch runs with simultaneous failures hold outage alerts until a later known check | F12 |
| alerts | alert_settings, alert_recipients, alert_links, alert_deliveries | Per-workspace quiet hours and kinds, verified recipients, hashed email actions, and one delivery per change and recipient | F14 |
| links | link_pages, link_results | One leased monitor per watched page. Saved destinations, last good results, skip lists and link confirmations. One open link summary per site | F15 |
| jobs | jobs, check_ins | Workspace-owned schedules with optional sites. Ping keys are hashed. Check-ins and missed runs use scheduled due times. | F17 |
| integrations | slack_states, slack_connections, webhook_connections | Hashed one-use OAuth state and versioned workspace destinations. Tokens, webhook addresses and signing secrets are encrypted. | F18 |
| proofs | site_proofs | A distinct value per workspace and site, scheduled verification and two weekly misses before proof ends. | F19 |
| forms | forms, form_tests, inbound_messages | Saved form setup, durable test states, and inbound receipt digests with time and match. No inbound message bodies. | F20 |
| reports | reports | Key stored hashed, plus an encrypted copy so "Copy link" works | F21 |
| account deletion | auth_deletions | Pending Auth removal by provider identity and retry time. The row disappears after removal. Owned outbox messages reference their workspace or account. | F22 |

History is trimmed daily to a working plan's length, with the trim day on the workspace. Observations that match the one before only update its `last_seen`.

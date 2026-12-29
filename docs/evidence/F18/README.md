# F18 verification

- `pnpm verify` passed 393 tests across 38 files, builds, and startup checks. `pnpm e2e` passed all 86 tests.
- Compared Connect and the Slack-disconnected state at 390 px and 1280 px. Compared the actual Slack payload in the fixture viewer at 390 px and the approved 680 px desktop width.
- The browser approved the local Slack installation, chose the client-sites channel, sent a test, disconnected, and reconnected. A confirmed MX change produced one Slack post with before and now values. Revoking the fake bot showed the disconnected message and the fixed email still arrived.
- The webhook used the Connect JSON fields plus a stable ID. Its signing secret was visible in the save response and absent after reload. The Node example shown in Connect verified the exact received body and rejected changed bytes and an old timestamp.
- The loopback checker accepted the public-looking HTTPS fixture, refused a private literal and a private DNS answer on a later attempt, and made no second request after a redirect.
- A manual request to the running loopback checker returned receiver status 204 for one exact signed body and refused the private destination.
- A receiver that held its response open left the email dispatcher free to send. Retry checks covered the one- then two-minute waits, a stable body and ID, refreshed signatures, and a one-day expiry visible in Connect even after another delivery succeeded.
- Raw database checks confirmed encryption of the Slack token, webhook address and signing secret. One-use OAuth state checks rejected another workspace, expired state and replay. Saving the same Slack channel preserved its delivery version.
- Pending opening alerts are canceled on recovery, and the worker checks current alert settings before attempting a queued message. Removing recovery cancellation made the focused regression fail. The cancellation was restored.
- The tech debt tracker records quiet-hours batching across destinations and recovery while the opening POST is already in flight.

| Screen | Phone | Desktop |
|---|---|---|
| Slack and webhooks settings | [390 px](Connect-phone.png) | [1280 px](Connect-desktop.png) |
| Captured Slack alert | [390 px](SlackAlert-phone.png) | [680 px](SlackAlert-desktop.png) |
| Disconnected Slack and expired webhook retry | [390 px](States2-phone.png) | [1280 px](States2-desktop.png) |

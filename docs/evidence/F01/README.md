# F01 verification

- `pnpm verify` passed with 39 tests, one new migration, and successful builds and startup refusal checks.
- `pnpm e2e` passed all 14 tests. The public navigation, same-origin fonts, keyboard focus, 404, and both forms ran on phone and desktop. The form journeys ran with JavaScript disabled and checked the database rows.
- Removing the launch-list insert made the phone journey fail on the missing row. Restoring the insert returned the suite to green.
- With the web server pointed at an absent local database, submitting the launch form with and without JavaScript opened the error page with the way home. Each submission produced exactly one sanitized `unexpected_error` line. No email or query appeared in the log or page.
- Checked layout, type, colors, and spacing against the approved screenshots at 390 and 1280 px. The launch confirmation uses the generic approved wording from States2.

| Page | 390 × 844 | 1280 × 900 |
|---|---|---|
| Home | [Phone](Main-phone.png) | [Desktop](Main-desktop.png) |
| Watch | [Phone](Watch-phone.png) | [Desktop](Watch-desktop.png) |
| Pricing | [Phone](Pricing-phone.png) | [Desktop](Pricing-desktop.png) |
| Support | [Phone](Support-phone.png) | [Desktop](Support-desktop.png) |
| Privacy | [Phone](Privacy-phone.png) | [Desktop](Privacy-desktop.png) |
| Terms | [Phone](Terms-phone.png) | [Desktop](Terms-desktop.png) |
| Notify | [Phone](Notify-phone.png) | [Desktop](Notify-desktop.png) |
| Launch confirmation | [Phone](NotifyDone-phone.png) | [Desktop](NotifyDone-desktop.png) |
| Missing page | [Phone](NotFound-phone.png) | [Desktop](NotFound-desktop.png) |
| Unexpected error | [Phone](Unavailable-phone.png) | [Desktop](Unavailable-desktop.png) |

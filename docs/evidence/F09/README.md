# F09 verification

- Opened signup, confirmation, sign-in, forgot, and reset in one browser journey using fake mail. Opening either email link left the account unchanged. The form submission confirmed the account or saved the new password, and reopening the link showed the expiry message.
- Created an account in the paid-enabled local web process, verified it, then signed in as the same user in the paid-disabled process. A visit to signup on that process redirected to the launch list.
- A signed-out visit to the app redirected to sign-in and returned after a successful sign-in. An old cookie lost access after the reset. An otherwise identical sign-in request worked with the matching Origin and created no session with a foreign or missing Origin.
- Compared signup, sign-in, and forgot responses for known and absent addresses. Tested the visitor and address rate limits with no plaintext address in the counters.
- The Supabase HTTP stub verified generated links, confirmed and reset through the OTP endpoint, checked the credentials, and changed the password. The Resend stub received both email formats and the same idempotency key on retry.
- Tested one-hour expiry, single use under concurrent submissions, one delivery per key under concurrent attempts, increasing waits, and retirement after one day. The fake outbox delivered the support form to the configured address.
- Removing session revocation made the reset test fail because the old cookie still worked. The check passed after revocation was restored.
- Compared the approved screens at 390 and 1280 px and checked visible keyboard focus. The email screenshots show the HTML rendered from fake deliveries.

| Screen | 390 × 844 | 1280 × 900 |
|---|---|---|
| Signup | [Phone](Signup-phone.png) | [Desktop](Signup-desktop.png) |
| Check your inbox | [Phone](VerifySent-phone.png) | [Desktop](VerifySent-desktop.png) |
| Sign in | [Phone](SignIn-phone.png) | [Desktop](SignIn-desktop.png) |
| Forgot password | [Phone](Forgot-phone.png) | [Desktop](Forgot-desktop.png) |
| Reset link sent | [Phone](ResetSent-phone.png) | [Desktop](ResetSent-desktop.png) |
| Choose a new password | [Phone](Reset-phone.png) | [Desktop](Reset-desktop.png) |
| Confirmation email | [Phone](EmailVerify-phone.png) | [Desktop](EmailVerify-desktop.png) |
| Password reset email | [Phone](EmailReset-phone.png) | [Desktop](EmailReset-desktop.png) |
| Expired link | [Phone](States2-phone.png) | [Desktop](States2-desktop.png) |

`pnpm verify` passed with 299 tests, builds, and startup checks. `pnpm e2e` passed all 58 browser tests.

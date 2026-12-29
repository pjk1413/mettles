# States shown in the app

| Approved state | Real situation and browser coverage |
|---|---|
| We couldn't check DMARC | The fixture resolver gives a temporary DNS error. [F23 states](../../../tests/e2e/F23-states.spec.ts) |
| northpine doesn't look like a domain | Free check submitted with no ending. [F23 keyboard](../../../tests/e2e/F23-keyboard.spec.ts) |
| That's a lot of checks | The visitor hits the real request limit. [F06 free checks](../../../tests/e2e/F06-free-checks.spec.ts) |
| This result has expired | An expired result gives the styled 410 state before and after worker cleanup. [F06 free checks](../../../tests/e2e/F06-free-checks.spec.ts) |
| Check your inbox | Signup sends the fixture confirmation email. [F23 keyboard](../../../tests/e2e/F23-keyboard.spec.ts) |
| Nothing needs you right now | The watcher verifies a healthy baseline and leaves the fix list empty. [F13 watch pages](../../../tests/e2e/F13-watch-pages.spec.ts) |
| You've used all 50 sites | A full Agency workspace tries to add site 51. [F11 sites](../../../tests/e2e/F11-sites.spec.ts) |
| Your payment didn't go through | A captured fake payment enters the renewal grace period. [F10 billing](../../../tests/e2e/F10-billing.spec.ts) |
| Watching is paused | The fake renewal reaches the end of its grace period. [F10 billing](../../../tests/e2e/F10-billing.spec.ts) |
| No pages yet | A real watched site has no watched link pages. [F23 states](../../../tests/e2e/F23-states.spec.ts) |
| No forms yet | The site has no saved forms. [F23 states](../../../tests/e2e/F23-states.spec.ts) |
| No jobs yet | A new workspace visits Jobs before creating a job. [F23 states](../../../tests/e2e/F23-states.spec.ts) |
| Loading your sites | The list waits for the local database and shows its route loading state. [F23 states](../../../tests/e2e/F23-states.spec.ts) |
| We couldn't load this | An isolated fake web server cannot connect to its local database. [F23 states](../../../tests/e2e/F23-states.spec.ts) |
| This form has a CAPTCHA | The checker reads the actual CAPTCHA fixture and refuses submission. [F23 states](../../../tests/e2e/F23-states.spec.ts) |
| We didn't find the record | Neither proof method exists at the fixture when Check now is used. [F23 states](../../../tests/e2e/F23-states.spec.ts) |
| The page didn't open | The saved link-page fixture returns unavailable. [F15 link watching](../../../tests/e2e/F15-links-watching.spec.ts) |
| Slack is disconnected | The fake provider revokes the connected bot. [F18 integrations](../../../tests/e2e/F18-integrations.spec.ts) |
| Mail is back to normal | The MX issue closes when the original value returns. [F23 keyboard](../../../tests/e2e/F23-keyboard.spec.ts) |
| Got it | The owner marks a verified change as expected. [F13 watch pages](../../../tests/e2e/F13-watch-pages.spec.ts) |
| You're on the list | The launch notice form is submitted. [F01 public pages](../../../tests/e2e/F01-public.spec.ts) |
| Remove alpha.example? | The actual site's removal confirmation displays its domain. [F13 watch pages](../../../tests/e2e/F13-watch-pages.spec.ts) |
| Turn off this report? | The report owner opens the revocation confirmation. [F21 reports](../../../tests/e2e/F21-reports.spec.ts) |
| Delete your account? | An owner opens the confirmation and must type the account email. [F22 account exit](../../../tests/e2e/F22-account-exit.spec.ts) |
| This report isn't available | An invalid, revoked, removed or downgraded share link returns the same 404. [F21 reports](../../../tests/e2e/F21-reports.spec.ts) |
| There's nothing on this hook | An unknown app address returns the branded 404. [F01 public pages](../../../tests/e2e/F01-public.spec.ts) |
| This link has expired | A used or expired verification or reset link is reopened. [F09 accounts](../../../tests/e2e/F09-accounts.spec.ts) |

| Additional state capture | Phone | Desktop |
|---|---|---|
| No jobs yet | [390 px](captures/NoJobs-phone.png) | [1280 px](captures/NoJobs-desktop.png) |
| No forms yet | [390 px](captures/NoForms-phone.png) | [1280 px](captures/NoForms-desktop.png) |
| No pages yet | [390 px](captures/NoPages-phone.png) | [1280 px](captures/NoPages-desktop.png) |
| Loading your sites | [390 px](captures/LoadingSites-phone.png) | [1280 px](captures/LoadingSites-desktop.png) |
| We couldn't load this | [390 px](captures/UnavailablePage-phone.png) | [1280 px](captures/UnavailablePage-desktop.png) |
| This form has a CAPTCHA | [390 px](captures/FormCAPTCHA-phone.png) | [1280 px](captures/FormCAPTCHA-desktop.png) |
| We didn't find the record | [390 px](captures/MissingProof-phone.png) | [1280 px](captures/MissingProof-desktop.png) |
| We couldn't check DMARC | [390 px](captures/UnknownDMARC-phone.png) | [1280 px](captures/UnknownDMARC-desktop.png) |

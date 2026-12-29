# Page and action coverage

The page matrix checks the implemented page inventory against its fixture URLs. It visits each page at 320, 390 and 1280 px, including both site-name lengths on the site pages and both job-name lengths on job detail and edit. It inspects visible targets and control wiring, audits with axe, and follows same-app links through the real HTTP entry points. External contact links and public URLs remain outside the fixture crawler.

The browser journeys exercise the effects of buttons and disclosures whose results depend on application state.

| Actions | Browser proof |
|---|---|
| Public navigation, search submission, launch notice and support | [F01 public pages](../../../tests/e2e/F01-public.spec.ts), [F06 free checks](../../../tests/e2e/F06-free-checks.spec.ts), [F23 keyboard](../../../tests/e2e/F23-keyboard.spec.ts) |
| Result tabs, copy, selector, recheck and guidance | [F07 results](../../../tests/e2e/F07-results.spec.ts), [F08 guides](../../../tests/e2e/F08-guides.spec.ts), [F13 watch pages](../../../tests/e2e/F13-watch-pages.spec.ts) |
| Signup, email confirmation, sign-in and reset | [F09 accounts](../../../tests/e2e/F09-accounts.spec.ts), [F23 keyboard](../../../tests/e2e/F23-keyboard.spec.ts) |
| Plan purchase, receipts, downgrade and cancel | [F10 billing](../../../tests/e2e/F10-billing.spec.ts), [F23 keyboard](../../../tests/e2e/F23-keyboard.spec.ts) |
| Sites review, filters, search, pause, fix, undo and confirmed removal | [F11 sites](../../../tests/e2e/F11-sites.spec.ts), [F13 watch pages](../../../tests/e2e/F13-watch-pages.spec.ts), [F23 keyboard](../../../tests/e2e/F23-keyboard.spec.ts) |
| Alert confirmation, test send and scoped alert actions | [F14 alerts](../../../tests/e2e/F14-email-alerts.spec.ts) |
| Adding pages, link checks, security headers and stopping checks | [F15 links](../../../tests/e2e/F15-links-watching.spec.ts), [F16 security](../../../tests/e2e/F16-security-watching.spec.ts) |
| Job setup, edits, address rotation, pause and removal | [F17 jobs](../../../tests/e2e/F17-jobs.spec.ts), [F23 keyboard](../../../tests/e2e/F23-keyboard.spec.ts) |
| Slack connection, test and disconnect, webhook setup and delivery | [F18 integrations](../../../tests/e2e/F18-integrations.spec.ts) |
| Starting proof, copy buttons, check results and proof loss | [F19 proof](../../../tests/e2e/F19-proof.spec.ts), [F23 states](../../../tests/e2e/F23-states.spec.ts) |
| Form selection, proof return, test, recovery, pause, edit and stop | [F20 forms](../../../tests/e2e/F20-forms.spec.ts), [F23 states](../../../tests/e2e/F23-states.spec.ts) |
| Creating, opening, copying and revoking a report | [F21 reports](../../../tests/e2e/F21-reports.spec.ts) |
| Account edits, signing out, download and confirmed deletion | [F22 account exit](../../../tests/e2e/F22-account-exit.spec.ts) |

The matrix checks rendered bracketed copy against the registry. The [registry test](../../../apps/web/app/(public)/pending-text.test.ts) also checks for bracketed placeholders added directly to application source.

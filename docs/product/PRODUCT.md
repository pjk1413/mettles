# Product

Mettles checks the parts of a website that break quietly (mail records, DNS, certificates, redirects, links, security headers, contact forms and scheduled jobs), says what changed, whether it matters, and how to fix it. Tagline: "Little tools. Less trouble."

**Who it's for.** A small agency, freelancer or IT provider looking after many client sites. Second: one developer or business with a few.

**Shape.** Free one-off checks with no account, and one subscription called Watch that repeats them and sends alerts.

## Rules that never bend
1. **Say only what was tested.** Passing Mail Check does not mean mail reaches the inbox, and the page says so. A header check is not a security audit. A job check-in means the job ran, not that its result is good.
2. **"Couldn't check" is its own answer.** A timeout, refusal or server error on the way is never shown as a problem and never as a pass, and never raises an alert. The one exception is a site that doesn't respond at all, twice (CHECKS.md, Availability).
3. **Code decides, not AI.** Results, severity and alerts come from ordinary code. There is no AI model in the product.
4. **We never change anything of the customer's.** No writes to DNS, sites or forms, apart from the marked test lead the owner agreed to.
5. **Active tests need proof of control.** Forms run only on a site whose owner added our DNS record or file. Reading public records and pages needs no proof.
6. **Watching a site is not owning it.** Never say or imply that the customer owns a domain because they added it.
7. **No surprise charges.** Reaching a limit blocks adding more. Nothing upgrades or bills by itself.
8. **Quiet by default.** Check twice before alerting. One message per problem, one when it's fixed.
9. **One customer never sees another's data**, not even that it exists.
10. **Paid signup is off until Patrick turns it on** (`PAID_SIGNUP`), after a person has reviewed the high-risk code. Until then, paid buttons say "Tell me when it opens" and lead to `/notify`.

## Plans
| | Check | Solo | Agency |
|---|---|---|---|
| Price | Free | $12 a month | $49 a month |
| Sites watched | 0 | 5 | 50 |
| Pages checked for links | 0 | 5 | 100 |
| Forms | 0 | 2 | 20 |
| Jobs | 0 | 5 | 50 |
| Email recipients | 0 | 2 | 10 |
| Slack and webhook alerts | No | Yes | Yes |
| Change history | None | 90 days | 1 year |
| Client reports | No | No | Yes |

- Monthly only. No trial. Cancelling keeps watching until the paid month ends, then pauses. Sites and history are kept.
- Failed payment: watching continues 3 days, then pauses until payment succeeds. Nothing is deleted.
- Switching to Solo is refused until the workspace fits Solo's limits. The page says what to remove.
- One person per workspace. No teams in this release.

## The signed-in app
Five menu items: **To fix, Sites, Jobs, Reports, Settings** (tabs: Alerts, Slack and webhooks, Billing, Account).
- **To fix** is the first screen once there are sites: every open problem, "Do these now" then "Fix these this week", newest first inside each. One click opens the fix.
- **One page per site** holds everything about it: open problems with steps at the top, then "Everything we check", recent changes and settings.
- Say "site", not "domain", unless the DNS name itself is meant.
- Every fix offers the actions that fit: "I fixed it, check now", "This was expected", "Send these steps to someone" (copies the steps and a plain mailto link; no account needed to read them).
- DNS steps name the DNS provider when the name servers identify it (CHECKS.md). Otherwise: "your DNS provider".
- "This was expected" can be undone for 30 days from the site's recent changes.

## Words
Plain and short. Say what happened, whether it matters, what to do. Use the text in `design/screens/`; where a screen shows sample data, keep the sentence and swap the data. "Fix now" and "Fix this week" are the only two urgencies people see. No exclamation marks, no "Oops", no blame. Times are in the workspace's time zone.

Text in [SQUARE BRACKETS] (support address, legal wording, refund policy, dates) is waiting for Patrick. Keep the brackets in `packages/core/src/pending-text.json`, the one place they live, and render them as they are. F24 makes the paid launch refuse to start while any remain.

## Not in this release
AI, automatic fixes, DMARC report processing, incoming webhook monitoring, SMS, team seats, a public API, white-labeling, native apps, annual billing, inbox placement tests, checking pages behind a login, forms that need a browser or have a CAPTCHA, payment or file upload, an admin site, analytics.

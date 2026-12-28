# What each check does

The exact rules. `packages/checks` holds the logic, `apps/checker` runs it. Every finding has a status: `pass`, `problem` (to fix), `advice` (could be better), `unknown` (couldn't check) or `not_checked` (we need something first).

"Things to fix" counts problems only. All of the security headers together count as at most one.

Limits on every outside call: 5 seconds per DNS query with one retry on another server, 10 seconds per web request, 2 MB read per page, 10 redirects, 60 seconds for a whole check.

## Mail
**SPF** (TXT at the domain starting `v=spf1`)
- None, or more than one: problem. Syntax error: problem.
- More than 10 DNS lookups, counting `include`, `a`, `mx`, `ptr`, `exists` and `redirect` all the way down: problem. Show the count.
- `+all` or bare `all`: problem. `?all`, or no `all` and no `redirect`: advice. `~all` and `-all`: pass.
- An include that can't be resolved because of a timeout makes the lookup count unknown, not failed.

**MX**
- A single `0 .` means "this domain accepts no mail": pass, and say so.
- None: advice (mail falls back to the web server). A host that is an IP address, doesn't exist or has no address: problem. A host that is an alias (CNAME): advice.

**DMARC** (TXT at `_dmarc`, else at the organization's domain, found with the public suffix list)
- None in either place, more than one, or an invalid or missing `p`: problem. `p=none`: advice, "watch only". No `rua`: advice. A subdomain uses the parent's `sp`, or `p` if there is none, and the page says it is inherited.

**DKIM** needs a selector from the visitor. Without one: `not_checked`, never missing. With one: no record, an empty key or an unreadable key is a problem; RSA under 1024 bits a problem, 1024 advice.

## Domain
- **Name servers.** Listed servers answer with the same serial or records: pass. None answers: unknown.
- **Certificate.** Wrong name, untrusted, expired, or 14 days or less left: problem. 15 to 30 days left: advice. The connection must complete with verification off only to read the certificate; nothing is sent over it.
- **Redirects.** Start from `http://domain`. Ends on HTTPS: pass. Ends on HTTP, loops or passes 10 hops: problem.
- **Availability.** 200 to 399: pass. 500 and up, refused, or no address: problem. 401, 403, 429: unknown, "turned us away". A single timeout in a free check: unknown.

**DNS provider name.** From the name servers' registrable domain, using a small list in the code (Cloudflare, Route 53, GoDaddy, Namecheap, Google Cloud DNS, Azure DNS, Squarespace, Wix, Shopify, DigitalOcean, Hostinger, Bluehost, IONOS, DNSimple, NS1, Vercel, Netlify). Not on the list: "your DNS provider".

## Links
Reads one page's `a[href]` links, up to 200 unique http and https addresses. HEAD first, then GET if HEAD fails. At most 2 at a time per host. Skips links the customer lists, and any whose path has `logout`, `signout`, `delete`, `unsubscribe` or `/cart/add`.
- 404, 410, a host that doesn't exist, or 5xx on two tries: problem, "missing page" or "missing file" by its extension.
- 401, 403, 405, 429, 999, timeouts: unknown, "couldn't be checked". Never an alert.
- When watching: a link whose final registrable domain differs from the saved one is "goes somewhere new", a problem.

## Security headers
Reads the final HTTPS page. The six: Strict-Transport-Security, Content-Security-Policy, X-Content-Type-Options, Referrer-Policy, Permissions-Policy, and frame protection (`X-Frame-Options` or CSP `frame-ancestors`). In the free check, missing ones are one thing to fix. When watching, a header that was never there is shown but never alerts; one that disappears or weakens (HSTS max-age under 180 days or shorter than saved, frame protection loosened) does.

## Watching
The first good answer for each thing is the baseline. An unknown answer never becomes the baseline and never replaces one.

| What | How often | Opens an issue when | Urgency |
|---|---|---|---|
| MX, NS records | hourly | the set differs from the baseline | now |
| SPF, DMARC, saved DKIM | hourly | removed, changed or newly a problem | this week |
| A, AAAA, CNAME | hourly | no address in the answer was ever seen before | this week |
| Other TXT | hourly | added, removed or changed | this week |
| Certificate | daily | invalid or wrong name | now |
| | | 14 days left; 30 if it was issued for more than 100 days | this week; now at 1 day |
| Redirects | 15 minutes | the final host changes | now |
| | | the path or number of hops changes | this week |
| Availability | 15 minutes | 5xx, refused, no address or timeout | now |
| Links on chosen pages | daily | broken or somewhere new | this week |
| Security headers | daily | removed or weakened | this week |
| Forms | daily | two test leads in a row don't arrive | now |
| Jobs | own schedule | no check-in by the due time plus the grace period | now |

**Check twice.** A difference is checked again by a later tick, at least 4 minutes on, before an issue opens. If the second look disagrees, nothing is sent. Jobs and certificates' dates need no second look. Forms use their own second test.

**Group.** Changes of the same kind on one site found within one check are one issue. All broken links on a site are one issue a day.

**Certificate reminders** go out at 30 (long-lived certificates only), 14, 7 and 1 days. They belong to one issue.

**Recovery.** The first good answer that matches the baseline closes the issue and sends one "fixed" message, unless the issue was never sent. **"This was expected"** makes the new value the baseline and closes the issue without a "fixed" message.

**Alert settings.** Each kind can be switched off; security headers start off, everything else on. Issues still show on the site when a kind is off. Quiet hours hold everything except "now" until they end, then send it as one message. Paused sites are not checked.

## Forms
Fetches the page and reads ordinary HTML forms. Not supported, with a plain reason: CAPTCHA, payment fields, file upload, forms with no `action` that only scripts can send, forms behind a login.

Fills fields by type and name (name, email, phone, message; first real option of a select; required checkboxes ticked), always with "This is an automatic Mettles test. Please ignore it." and an address like `test-7f3k@in.mettles.dev`. Hidden fields keep their page values. Uses the form's own method, encoding and cookies.

The form must accept the submission (2xx or 3xx), and an email holding that test's key must reach the test address within 10 minutes. If not, one more test 15 minutes after the first. Both missing: issue. A page that doesn't load is "couldn't test", not a failure.

## Jobs
Schedules: hourly, daily, weekly or monthly, with a time, in the workspace's time zone. When clocks change, a daily job is due once that day. A month without the chosen day uses its last day. Grace: 5 minutes, 30 minutes or 2 hours. Watching starts with the first check-in. An early check-in counts for the next due time if it is within half the interval. `/ping/{key}` accepts GET, HEAD and POST and always answers quickly with `ok`; a wrong key gets 404 and changes nothing.

# Security

Basics done properly. These are requirements, tested in the features named.

## Customers are separate (F10, F11)
- Every repo function on customer data takes the workspace id and filters by it. Services get the workspace from the session, never from the request.
- Someone else's id gives 404, the same as one that doesn't exist.
- A test walks every page and API address as customer B with customer A's ids.
- Row level security is on for every table, with no policies, so Supabase's public API sees nothing. The app connects as the owner. `tests/database.test.ts` checks it.

## Opening addresses strangers give us (F02)
Only `apps/checker` does it, through `packages/checks/src/net/`. It has no database address and one secret.
- Allow only http and https on ports 80 and 443, and DNS on 53.
- Resolve the name ourselves, refuse unless **every** answer is a public address (use `ipaddr.js` ranges; IPv4 inside IPv6 counts as IPv4), then connect to that exact address with the right Host and SNI. Never resolve twice.
- Check again on every redirect. Never follow to an IP address, an internal name or another port.
- No cookies between hosts, no credentials in addresses, no proxies from the environment.
- Limits from CHECKS.md stop slow or endless answers. Decompressed size counts.
- **In tests** the fixture internet answers with real-looking public addresses, and a test-only connector sends those to local servers *after* the guard has approved them. So tests run the real guard. The connector exists only with `FAKE_SERVICES=1`, which production refuses.

## Sessions (F09)
- Passwords live in Supabase Auth. Mettles never stores them.
- Our own session: a random 256-bit cookie, stored hashed; HttpOnly, Secure outside local work, SameSite=Lax, 30 days. Changing or resetting a password ends every other session.
- Requests that change something need a matching Origin header.
- Sign-in, sign-up, reset and ping are rate limited. Answers never reveal whether an email has an account.
- Links in emails open a page with a button. Opening a link alone never changes anything, because mail scanners open links.

## Payments (F10)
- Access comes from a `subscriptions` row, written only from what Stripe says. A browser request can't grant a plan.
- Webhooks: check the signature on the raw body, save the event id once, then ask Stripe for the subscription's current state. Order and repeats then don't matter.
- Limits are checked inside the same transaction that adds the thing, with the workspace row locked.
- Live Stripe keys are refused unless `PAID_SIGNUP=1`, and in production `PAID_SIGNUP=1` is refused unless `REVIEWED_BY` names the person who reviewed the high-risk code.

## Secrets and logs
- Settings come through `env()`; nothing secret in code, tests, evidence or logs. Never log emails, tokens, webhook addresses or full IP addresses. Visitor limits store a keyed hash of the address.
- Slack tokens, webhook addresses and signing secrets are encrypted (AES-256-GCM, `SECRETS_KEY`). Ping keys, report keys, sessions and emailed links are stored hashed; result links too.

## Pages
- React escapes everything; `dangerouslySetInnerHTML` is banned by lint. Records, link text and page titles come from strangers and can hold anything.
- Results, reports and the app are `noindex`. Reports and results send `Referrer-Policy: no-referrer`.

## Needs a person before paid launch
Sign-in and customer separation, payments, data deletion, the network guard, and production secrets. An agent's review does not replace it.

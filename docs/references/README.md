# Library docs

Read the current official docs before using a library feature you aren't sure about. Versions are pinned in `package.json`.

| For | Where |
|---|---|
| Next.js 16 App Router | The installed version's own docs in `apps/web/node_modules/next/dist/docs/`, or https://nextjs.org/docs/app. Conventions changed since older versions, so check before writing. Every page in the app folder renders per request (`dynamic = "force-dynamic"` in the layout) |
| Drizzle | https://orm.drizzle.team/docs |
| Supabase Auth, admin links | https://supabase.com/docs/reference/javascript/auth-admin-generatelink and `verifyOtp` with `token_hash` |
| Stripe Checkout, portal, webhooks | https://docs.stripe.com/checkout, https://docs.stripe.com/customer-management, https://docs.stripe.com/webhooks. The SDK's `webhooks.generateTestHeaderString` signs events in tests |
| Resend sending and inbound | https://resend.com/docs. Webhooks are signed with Svix headers |
| Slack | https://docs.slack.dev/authentication/installing-with-oauth, `chat.postMessage`, `conversations.list` |
| SPF, DKIM, DMARC, null MX | RFC 7208, RFC 6376, RFC 7489, RFC 7505 |

Libraries already chosen, to add when a feature needs them: `dns-packet` (DNS messages), `ipaddr.js` (address ranges), `tldts` (registrable domains), `node-html-parser` (links and forms), `stripe`, `resend`, `@supabase/supabase-js`. Anything else with a runtime cost needs a line in the feature's plan saying why.

# Deploy Mettles

Patrick owns the provider accounts, DNS, secrets and launch decisions. Use one production Google Cloud project and region. The first release can serve free checks and the launch list with `PAID_SIGNUP=0`. Keep the last working image digest and Cloud Run revision for each service. [Operations and rollback](OPERATIONS.md)

## Prepare Google Cloud

- [ ] Enable Cloud Run, Artifact Registry, Compute Engine networking, Cloud Scheduler, Secret Manager and Cloud Monitoring/Logging. Create a regional Artifact Registry Docker repository. Build `Dockerfile.web`, `Dockerfile.worker` and `Dockerfile.checker` from the same green main commit for Linux amd64. Publish each image with the commit SHA and deploy by digest. [Artifact Registry Docker images](https://docs.cloud.google.com/artifact-registry/docs/docker/pushing-and-pulling)
- [ ] Use four dedicated service accounts. The web and worker accounts can read only their own Secret Manager entries and invoke the checker. The scheduler account can invoke only the worker. The checker runs as a dedicated identity with zero roles, including inherited project roles. Grant invoker on the checker service to web and worker as callers. Give the deployer permission to attach the identities. [Cloud Run service identity](https://docs.cloud.google.com/run/docs/securing/service-identity), [Service-to-service authentication](https://docs.cloud.google.com/run/docs/authenticating/service-to-service)
- [ ] Create a regional VPC subnet, Cloud Router, and Public NAT gateway using a reserved regional external IPv4 address. Configure the three services for Direct VPC egress and route all traffic through it. Confirm the observed outbound address from each service and give it to any customers who need to allowlist form traffic. Keep checker network paths to internal systems closed. [Cloud Run static outbound IP](https://docs.cloud.google.com/run/docs/configuring/static-outbound-ip)
- [ ] Create a global external HTTPS load balancer, managed TLS certificate and serverless network endpoint group for **web**. Set web ingress to internal and Cloud Load Balancing and allow unauthenticated invocation on that service. Use the load balancer IP in the public hostname's A record and verify certificate status. Keep the worker and checker behind IAM authentication on their Cloud Run service URLs. [Cloud Run custom domains](https://docs.cloud.google.com/run/docs/mapping-custom-domains), [Cloud Run ingress](https://docs.cloud.google.com/run/docs/securing/ingress)
- [ ] Overwrite the web backend request header with `X-Forwarded-For: {client_ip_address}`. Mettles uses the rightmost value for visitor bucketing. Before opening anonymous checks, confirm two independent test clients use different buckets and that adding a caller-supplied forwarding header leaves a client's bucket unchanged. Do this through the public origin so the test includes any headers appended by downstream proxies. Leave free checks paused if either check fails. [Load balancer header replacement](https://docs.cloud.google.com/load-balancing/docs/https#x-forwarded-for_header), [Custom header variables](https://docs.cloud.google.com/load-balancing/docs/https/custom-headers-global)

## Prepare provider projects

- [ ] Create the production Supabase project near Cloud Run. Use its IPv4 session pooler with verified TLS for PostgreSQL, approved database credentials and the Supabase CA trusted by Node if required. Store the connection string as `DATABASE_URL`. Keep automatic backups enabled, record the selected retention, and test a restore of the database and Auth together before launch. Apply the tracked Drizzle migrations using the repo migration command from the target commit. Keep all tables behind row-level security and leave the local seed out. [Postgres connections](https://supabase.com/docs/guides/database/connecting-to-postgres), [Supabase TLS](https://supabase.com/docs/guides/database/psql), [Database backups](https://supabase.com/docs/guides/platform/backups)
- [ ] Enable email/password in Supabase Auth and set the site URL to the public HTTPS origin. Use the project URL for `SUPABASE_URL` and a server-side service role credential for `SUPABASE_SERVICE_ROLE_KEY`. Mettles sends verification and reset messages via Resend. Keep the service role on the server. [Supabase password auth](https://supabase.com/docs/guides/auth/passwords), [Supabase API keys](https://supabase.com/docs/guides/api/api-keys)
- [ ] Add and verify a sending domain or subdomain in Resend. Publish its supplied SPF and DKIM records at the exact labels and record types shown in the dashboard. Use a From address there as `MAIL_FROM`, verify `SUPPORT_EMAIL` can receive replies, and give `RESEND_API_KEY` the access needed to send and retrieve form test mail. Use the separate inbound MX records described below. Check that neither set replaces unrelated domain mail records. [Resend domain setup](https://resend.com/docs/dashboard/domains/introduction)
- [ ] Set up Stripe's two monthly recurring USD prices at $12 and $49. Set the Checkout subscription prices and a Billing Portal configuration allowing payment updates and invoice history. Handle plan changes and cancellation through Mettles Settings, then Billing. Point the Stripe webhook to the web origin at `/api/stripe/webhook` and enable the events below. Test the whole flow in Stripe test mode before using live settings. [Recurring prices](https://docs.stripe.com/products-prices/manage-prices), [Configure the customer portal](https://docs.stripe.com/customer-management/configure-portal), [Stripe webhooks](https://docs.stripe.com/webhooks)
  - Checkout `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`.
  - Subscriptions `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `customer.subscription.paused`, `customer.subscription.resumed`.
  - Invoices `invoice.paid`, `invoice.payment_failed`, `invoice.payment_succeeded`.

## Configure runtime and start

- [ ] For web and worker set these ordinary settings from the selected environment. Cloud Run sets `PORT`. Set `NODE_ENV=production`, `FAKE_SERVICES=0`, `PAID_SIGNUP=0`, `WEB_URL` (public HTTPS origin), `CHECKER_URL` (checker service URL), `CHECKER_AUDIENCE` (checker's Cloud Run audience), `SUPABASE_URL`, `MAIL_FROM`, `SUPPORT_EMAIL`, `INBOUND_DOMAIN`, and `SLACK_CLIENT_ID`. Add the complete Stripe settings group below when billing is configured.
- [ ] Pin secret versions on web and worker from Secret Manager. Create separate long random values for `CHECK_STATE_KEY`, `CHECKER_TOKEN` and `TASKS_TOKEN`, and use an independently generated 32-byte key for `SECRETS_KEY` encoded as hex. Keep `SECRETS_KEY` stable across revisions because it protects saved integrations. The names for web and worker are:

  | Use | Settings |
  |---|---|
  | Database and Auth | `DATABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` |
  | Internal checks and encryption | `CHECK_STATE_KEY`, `CHECKER_TOKEN`, `TASKS_TOKEN`, `SECRETS_KEY` |
  | Email and Slack | `RESEND_API_KEY`, `RESEND_WEBHOOK_SECRET`, `SLACK_CLIENT_SECRET` |
  | Billing group | `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_SOLO_PRICE`, `STRIPE_AGENCY_PRICE`, `STRIPE_PORTAL_CONFIGURATION` |

  The checker receives only `CHECKER_TOKEN` and ordinary runtime settings. Set the token on its revision from the authorized deployer, without granting Secret Manager access to the checker identity. Restrict who can read or change its revision configuration. Keep secret values out of source, command history, logs and runbooks. [Cloud Run secrets and service account permissions](https://docs.cloud.google.com/run/docs/configuring/services/secrets)
- [ ] Deploy the checker, then worker and web. Use web `/api/health` and worker and checker `/health` for startup checks. Check that web and worker can reach the database, both can invoke the checker, and its image and revision have no database configuration. Start with request-based billing and zero minimum instances. Set maximum instances based on the database connection budget.
- [ ] Create one Cloud Scheduler HTTP job on `*/5 * * * *` in UTC. Use the worker URL plus `/tick` and the POST method. Select OIDC using the scheduler account and the worker service URL as the audience, and set `x-tasks-token` from `TASKS_TOKEN` in the job's protected configuration. Limit access to the job configuration. Run the job once and check the worker response and the scheduler execution log. [Authenticate Scheduler HTTP targets](https://docs.cloud.google.com/scheduler/docs/http-target-auth)
- [ ] Verify DNS, TLS, health, one free check, the launch list, and private worker and checker invocation. Review the operations checks. Before paid launch, Patrick fills every bracket in `packages/core/src/pending-text.json`, records the human review in `REVIEWED_BY`, and verifies sign-in, isolation, payments, deletion, network guard and production secrets. Add the live Stripe group and `PAID_SIGNUP=1` together only after that review. Test a paid account on the approved host and keep the earlier Check-only revision available.

## Slack app setup

Create a Slack app for Mettles and enable bot OAuth. Set the OAuth redirect URL to `https://<your-mettles-host>/app/settings/connect/slack/callback`. Use the same host in `WEB_URL`. [Slack OAuth setup](https://docs.slack.dev/authentication/installing-with-oauth/)

Add the bot scopes `channels:read`, `groups:read`, `chat:write`, and `chat:write.public`. Invite the bot to any private channel that should receive alerts. Mettles lists channels during setup and posts through the bot token. [Channel listing](https://docs.slack.dev/reference/methods/conversations.list/) · [Posting messages](https://docs.slack.dev/reference/methods/chat.postMessage/)

Supply `SLACK_CLIENT_ID` and `SLACK_CLIENT_SECRET` to the web and worker services through their secret configuration. Set the same `SECRETS_KEY` on both services for encrypted tokens, webhook addresses and signing secrets. The checker receives the signed request and its destination under the existing checker authorization. It needs only its checker token.

In Mettles, open Settings, then Slack and webhooks. Connect Slack, select the channel, and send a test. The loopback fixture covers these steps in development and CI.

## Form lead delivery

Set `INBOUND_DOMAIN` to the verified receiving domain in Resend. The default is `in.mettles.dev`. Route the domain’s email to Resend so it accepts addresses issued by Mettles. [Resend inbound email](https://resend.com/docs/webhooks/emails/received)

Configure the `email.received` event at `https://<your-mettles-host>/api/inbound/forms` and set `RESEND_WEBHOOK_SECRET` on the web service. Mettles verifies the signature before it looks up a recipient or retrieves the email. The web service uses `RESEND_API_KEY` to retrieve the received text, then stores the receipt timestamp and match. [Webhook signatures](https://resend.com/docs/webhooks/verify-webhooks-requests) · [Retrieve received email](https://resend.com/docs/api-reference/emails/retrieve-received-email)

Development and CI send and receive leads through the local fixture site and signed loopback webhook.

## Cost to leave on

- [ ] Set a project budget and email Patrick at 50%, 90%, and 100% of actual spend and at 100% of forecast spend. Choose a limit after checking the cost estimates. Budget alerts notify the owner. Service scaling and quotas control usage. [Cloud Billing budgets](https://docs.cloud.google.com/billing/docs/how-to/budgets)

Indicative US list prices in USD. Check region, available free allowances, and the provider's live rates.

| Service | Idle and ongoing cost |
|---|---|
| Cloud Run | Zero minimum instances can scale to zero. Requests, CPU, memory and internet egress still accrue with use, including Scheduler ticks. [Pricing](https://cloud.google.com/run/pricing) |
| Artifact Registry | First 0.5 GiB free per billing account, then about $0.10 per GiB-month. Image retention and egress matter. [Pricing](https://cloud.google.com/artifact-registry/pricing) |
| Cloud NAT and its IP | One public NAT IP at $0.005/hour is about $3.65 over 730 hours. Add the gateway charge for assigned endpoints and $0.045 per GiB processed at the listed US rates. [Pricing](https://cloud.google.com/vpc/network-pricing#cloud-nat) |
| Public load balancer and DNS | US forwarding rules start around $18.25 over 730 hours, plus data processing and applicable network charges. Using existing DNS retains the registrar's rates. Cloud DNS starts at $0.20 per zone-month plus query charges. [Load balancer](https://cloud.google.com/vpc/network-pricing#lb), [Cloud DNS](https://cloud.google.com/dns/pricing) |
| Cloud Scheduler | The first three jobs per billing account are free. Additional jobs are about $0.10 per month even when paused. [Pricing](https://cloud.google.com/scheduler/pricing) |
| Secret Manager, Logging and Monitoring | Secret Manager starts charging beyond six active versions and the free access quota. Log volume, retention and monitoring features affect their charges. [Secrets](https://cloud.google.com/secret-manager/pricing), [Observability](https://cloud.google.com/stackdriver/pricing) |
| Supabase | Pro starts at $25/month even with zero traffic. Additional compute, storage, egress or recovery features can cost more. [Pricing](https://supabase.com/pricing) |
| Stripe | Standard US domestic cards are 2.9% + $0.30 per successful transaction and pay-as-you-go Billing lists 0.7% of Billing volume. Idle standard Billing has no recurring fee. [Payments](https://stripe.com/pricing), [Billing](https://stripe.com/billing/subscriptions/pricing) |
| Resend | Free tier includes 3,000 emails/month subject to the daily limit. Pro starts at $20/month. Check limits for both sending and receiving. [Pricing](https://resend.com/pricing) |
| Slack | The customer installs the app into their existing workspace within its plan's app limit. Patrick can use a free workspace for the integration check. [Pricing](https://slack.com/pricing) |

# Slack app setup

Create a Slack app for Mettles and enable bot OAuth. Set the OAuth redirect URL to `https://<your-mettles-host>/app/settings/connect/slack/callback`. Use the same host in `WEB_URL`. [Slack OAuth setup](https://docs.slack.dev/authentication/installing-with-oauth/)

Add the bot scopes `channels:read`, `groups:read`, `chat:write`, and `chat:write.public`. Invite the bot to any private channel that should receive alerts. Mettles lists channels during setup and posts through the bot token. [Channel listing](https://docs.slack.dev/reference/methods/conversations.list/) · [Posting messages](https://docs.slack.dev/reference/methods/chat.postMessage/)

Supply `SLACK_CLIENT_ID` and `SLACK_CLIENT_SECRET` to the web and worker services through their secret configuration. Set the same `SECRETS_KEY` on both services for encrypted tokens, webhook addresses and signing secrets. The checker receives the signed request and its destination under the existing checker authorization. It needs only its checker token.

In Mettles, open Settings, then Slack and webhooks. Connect Slack, select the channel, and send a test. The loopback fixture covers these steps in development and CI.

# Form lead delivery

Set `INBOUND_DOMAIN` to the verified receiving domain in Resend. The default is `in.mettles.dev`. Route the domain’s email to Resend so it accepts addresses issued by Mettles. [Resend inbound email](https://resend.com/docs/webhooks/emails/received)

Configure the `email.received` event at `https://<your-mettles-host>/api/inbound/forms` and set `RESEND_WEBHOOK_SECRET` on the web service. Mettles verifies the signature before it looks up a recipient or retrieves the email. The web service uses `RESEND_API_KEY` to retrieve the received text, then stores the receipt timestamp and match. [Webhook signatures](https://resend.com/docs/webhooks/verify-webhooks-requests) · [Retrieve received email](https://resend.com/docs/api-reference/emails/retrieve-received-email)

Development and CI send and receive leads through the local fixture site and signed loopback webhook.

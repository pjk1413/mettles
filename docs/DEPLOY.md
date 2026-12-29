# Slack app setup

Create a Slack app for Mettles and enable bot OAuth. Set the OAuth redirect URL to `https://<your-mettles-host>/app/settings/connect/slack/callback`. Use the same host in `WEB_URL`. [Slack OAuth setup](https://docs.slack.dev/authentication/installing-with-oauth/)

Add the bot scopes `channels:read`, `groups:read`, `chat:write`, and `chat:write.public`. Invite the bot to any private channel that should receive alerts. Mettles lists channels during setup and posts through the bot token. [Channel listing](https://docs.slack.dev/reference/methods/conversations.list/) · [Posting messages](https://docs.slack.dev/reference/methods/chat.postMessage/)

Supply `SLACK_CLIENT_ID` and `SLACK_CLIENT_SECRET` to the web and worker services through their secret configuration. Set the same `SECRETS_KEY` on both services for encrypted tokens, webhook addresses and signing secrets. The checker receives the signed request and its destination under the existing checker authorization. It needs only its checker token.

In Mettles, open Settings, then Slack and webhooks. Connect Slack, select the channel, and send a test. The loopback fixture covers these steps in development and CI.

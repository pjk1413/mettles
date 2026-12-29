import { z } from "zod";
import { env } from "./env";

const callback = "/app/settings/connect/slack/callback";
const scope = "channels:read,groups:read,chat:write,chat:write.public";
const gone = new Set(["invalid_auth", "not_authed", "token_revoked", "account_inactive", "team_access_not_granted"]);
const possibleDelivery = new Set(["fatal_error", "internal_error"]);
const responseStatus = z.object({ ok: z.boolean(), error: z.string().optional() });
const installation = z.object({
  access_token: z.string().min(1), team: z.object({ id: z.string().min(1), name: z.string().min(1) }),
});
const channelsPage = z.object({
  channels: z.array(z.object({ id: z.string().min(1), name: z.string().min(1), is_archived: z.boolean().optional() })),
  response_metadata: z.object({ next_cursor: z.string() }).optional(),
});

type Settings = { origin: string; rpc: string; redirectUri: string; clientId: string; clientSecret: string };
export type SlackChannel = { id: string; name: string };
export type SlackMessage = { text: string; blocks?: unknown[] };

export class SlackError extends Error {
  constructor(readonly disconnected = false, readonly unconfirmed = false) {
    super(disconnected ? "The Slack connection was revoked." : "Slack could not complete the request.");
  }
}

export function slackClient(settings: Settings) {
  async function call(method: string, init: RequestInit, query?: URLSearchParams) {
    const url = new URL(method, settings.rpc);
    if (query) url.search = query.toString();
    const response = await fetch(url, { ...init, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(8000) });
    if (!response.ok) throw new SlackError(response.status === 401, response.status >= 500);
    const data: unknown = await response.json();
    const status = responseStatus.safeParse(data);
    if (!status.success) throw new SlackError(false, true);
    if (!status.data.ok) {
      const code = status.data.error ?? "";
      throw new SlackError(gone.has(code), !code || possibleDelivery.has(code));
    }
    return data;
  }
  const authorization = (token: string) => ({ authorization: `Bearer ${token}` });
  return {
    authorize(state: string) {
      const url = new URL("/oauth/v2/authorize", settings.origin);
      url.search = new URLSearchParams({ client_id: settings.clientId, redirect_uri: settings.redirectUri, scope, state }).toString();
      return url.href;
    },
    async connect(code: string) {
      const data = installation.parse(await call("oauth.v2.access", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ client_id: settings.clientId, client_secret: settings.clientSecret, code, redirect_uri: settings.redirectUri }),
      }));
      return { token: data.access_token, teamId: data.team.id, teamName: data.team.name };
    },
    async channels(token: string): Promise<SlackChannel[]> {
      const channels = new Map<string, SlackChannel>();
      const params = new URLSearchParams({ types: "public_channel,private_channel", exclude_archived: "true", limit: "200" });
      for (let page = 0; page < 10; page++) {
        const data = channelsPage.parse(await call("conversations.list", { headers: authorization(token) }, params));
        for (const { id, name, is_archived } of data.channels) {
          if (!is_archived) channels.set(id, { id, name });
        }
        const cursor = data.response_metadata?.next_cursor;
        if (!cursor) break;
        params.set("cursor", cursor);
      }
      return [...channels.values()].sort((left, right) => left.name.localeCompare(right.name));
    },
    async post(token: string, channel: string, message: SlackMessage) {
      try {
        await call("chat.postMessage", {
          method: "POST", headers: { ...authorization(token), "content-type": "application/json" },
          body: JSON.stringify({ channel, ...message, unfurl_links: false, unfurl_media: false }),
        });
      } catch (error) {
        // Without a response, a post can already be visible. Leave it for the operator to check.
        throw error instanceof SlackError ? error : new SlackError(false, true);
      }
    },
  };
}

export function slackProvider() {
  const settings = env();
  const redirectUri = new URL(callback, settings.WEB_URL).href;
  if (settings.FAKE_SERVICES === "1") {
    if (!settings.SLACK_TEST_URL) return null;
    return slackClient({ origin: settings.SLACK_TEST_URL, rpc: new URL("/api/", settings.SLACK_TEST_URL).href,
      redirectUri, clientId: "mettles-fixture", clientSecret: "mettles-fixture-secret" });
  }
  if (!settings.SLACK_CLIENT_ID || !settings.SLACK_CLIENT_SECRET) return null;
  return slackClient({ origin: "https://slack.com", rpc: "https://slack.com/api/", redirectUri,
    clientId: settings.SLACK_CLIENT_ID, clientSecret: settings.SLACK_CLIENT_SECRET });
}

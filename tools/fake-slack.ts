import { randomUUID } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";

type Post = { text: string; channel: string; blocks?: unknown[] };
const channels = [{ id: "C100", name: "client-sites" }, { id: "C200", name: "general" }];

function data(request: IncomingMessage, run: (body: string) => void) {
  let text = "";
  request.setEncoding("utf8");
  request.on("data", (chunk: string) => {
    text += chunk;
    if (text.length > 50_000) request.destroy();
  });
  request.on("end", () => run(text));
}

function callback(value: string | null) {
  return value && /^http:\/\/localhost:441[08]\/app\/settings\/connect\/slack\/callback$/u.test(value) ? value : null;
}

export function fakeSlack() {
  const grants = new Map<string, string>();
  const tokens = new Set<string>();
  const posts: Post[] = [];
  let revoked = false;
  let nextDelivery: "rate-limited" | "no-acknowledgement" | undefined;
  return {
    posts,
    revoke() { revoked = true; },
    nextDelivery(mode: typeof nextDelivery) { nextDelivery = mode; },
    reset() { revoked = false; nextDelivery = undefined; posts.length = 0; },
    handle(request: IncomingMessage, response: ServerResponse): boolean {
      const url = new URL(request.url ?? "/", "http://127.0.0.1");
      const json = (body: unknown) => response.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(body));
      if (url.pathname === "/oauth/v2/authorize" && request.method === "GET") {
        const redirect = callback(url.searchParams.get("redirect_uri"));
        const state = url.searchParams.get("state") ?? "";
        if (!redirect || !/^[A-Za-z0-9_-]{43}$/u.test(state) || url.searchParams.get("client_id") !== "mettles-fixture") {
          response.writeHead(400).end();
          return true;
        }
        response.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }).end(
          `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Slack test workspace</title></head>
           <body style="font:18px system-ui;max-width:32rem;margin:3rem auto;padding:0 1rem"><main><h1>Approve the test Slack connection</h1>
           <p>Mettles can send messages to the Agency test workspace.</p>
           <form method="post" action="/oauth/v2/approve"><input type="hidden" name="state" value="${state}">
           <input type="hidden" name="redirect_uri" value="${redirect}"><button type="submit">Allow</button></form></main></body></html>`,
        );
        return true;
      }
      if (url.pathname === "/oauth/v2/approve" && request.method === "POST") {
        data(request, body => {
          const form = new URLSearchParams(body);
          const redirect = callback(form.get("redirect_uri"));
          const state = form.get("state") ?? "";
          if (!redirect || !/^[A-Za-z0-9_-]{43}$/u.test(state)) return void response.writeHead(400).end();
          const code = randomUUID();
          grants.set(code, redirect);
          const destination = new URL(redirect);
          destination.search = new URLSearchParams({ state, code }).toString();
          response.writeHead(303, { location: destination.href }).end();
        });
        return true;
      }
      if (url.pathname === "/api/oauth.v2.access" && request.method === "POST") {
        data(request, body => {
          const form = new URLSearchParams(body);
          const code = form.get("code") ?? "";
          const redirect = grants.get(code);
          if (!redirect || form.get("redirect_uri") !== redirect || form.get("client_id") !== "mettles-fixture" ||
            form.get("client_secret") !== "mettles-fixture-secret") return void json({ ok: false, error: "invalid_code" });
          grants.delete(code);
          const token = `fake-slack-${randomUUID()}`;
          tokens.add(token);
          json({ ok: true, access_token: token, team: { id: "T100", name: "Agency" } });
        });
        return true;
      }
      if (url.pathname === "/api/conversations.list" || url.pathname === "/api/chat.postMessage") {
        const token = request.headers.authorization?.replace(/^Bearer /u, "") ?? "";
        if (revoked || !tokens.has(token)) {
          json({ ok: false, error: "token_revoked" });
        } else if (url.pathname === "/api/conversations.list") {
          json({ ok: true, channels, response_metadata: { next_cursor: "" } });
        } else {
          data(request, text => {
            try {
              const body = JSON.parse(text) as Post;
              if (!channels.some(channel => channel.id === body.channel) || typeof body.text !== "string") {
                return void json({ ok: false, error: "channel_not_found" });
              }
              const mode = nextDelivery;
              nextDelivery = undefined;
              if (mode === "rate-limited") return void response.writeHead(429, { "retry-after": "1" }).end();
              posts.push({ text: body.text, channel: body.channel, blocks: body.blocks });
              if (mode === "no-acknowledgement") return void response.destroy();
              json({ ok: true });
            } catch {
              json({ ok: false, error: "invalid_json" });
            }
          });
        }
        return true;
      }
      return false;
    },
  };
}

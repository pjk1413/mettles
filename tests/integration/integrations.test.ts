import { once } from "node:events";
import { mkdtemp, mkdir, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { and, eq, isNotNull } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { checkerServer } from "../../apps/checker/src/server";
import { updateAlertSettings } from "../../packages/core/src/alerts";
import { configureWebhook, connectSettings, finishSlack, queueIntegrations, selectSlackChannel, sendIntegrations, startSlack } from "../../packages/core/src/integrations";
import { slackConnections, webhookConnections } from "../../packages/core/src/integrations/schema";
import { webhookVerificationExample } from "../../packages/core/src/integrations/service-signature";
import { queueEmail, retryMessages } from "../../packages/core/src/outbox";
import * as outboxRepo from "../../packages/core/src/outbox/repo";
import { messages } from "../../packages/core/src/outbox/schema";
import { db, env, now, postWebhook, resetClock, setClock, unseal } from "../../packages/core/src/providers";
import { fakeSlack } from "../../tools/fake-slack";
import { fixtureInternet } from "../fixtures/internet";
import { watchWorkspace } from "../setup/watch-workspace";

const minute = 60_000;
const anchor = Date.parse("2041-08-12T00:00:00Z");
const receiver = "beta.example";
const endpoint = `https://${receiver}/receive-mettles`;
const slack = fakeSlack();
const slackOrigin = "http://127.0.0.1:4413";
const email = "integration-fixture@example.test";
let fixture: Awaited<ReturnType<typeof fixtureInternet>>;
let checker: ReturnType<typeof checkerServer>;
let slackServer: ReturnType<typeof createServer>;
let workspace: Awaited<ReturnType<typeof watchWorkspace>>;
let mailDirectory: string;
let time: number;

beforeAll(async () => {
  await mkdir(".cache", { recursive: true });
  mailDirectory = await mkdtemp(resolve(".cache/integration-fixture-mail-"));
  vi.stubEnv("FAKE_MAIL_DIR", mailDirectory);
  vi.stubEnv("CHECKER_URL", "http://127.0.0.1:4419");
  vi.stubEnv("SLACK_TEST_URL", slackOrigin);
  vi.stubEnv("WEB_URL", "http://localhost:4418");
  fixture = await fixtureInternet();
  checker = checkerServer({ CHECKER_TOKEN: env().CHECKER_TOKEN, FAKE_SERVICES: "1" }, fixture.options);
  checker.listen(4419, "127.0.0.1");
  slackServer = createServer((request, response) => {
    if (!slack.handle(request, response)) response.writeHead(404).end();
  }).listen(4413, "127.0.0.1");
  await Promise.all([once(checker, "listening"), once(slackServer, "listening")]);
});

afterAll(async () => {
  await Promise.all([checker, slackServer].map(server => new Promise<void>(done => {
    server.closeAllConnections();
    server.close(() => done());
  })));
  await fixture.close();
  await rm(mailDirectory, { recursive: true });
  vi.unstubAllEnvs();
});

beforeEach(async () => {
  fixture.reset();
  slack.reset();
  time = anchor;
  setClock(() => new Date(time));
  workspace = await watchWorkspace();
  fixture.web(receiver, "/receive-mettles", { status: 204 });
});

afterEach(async () => {
  await db().delete(messages).where(eq(messages.destination, email));
  const [hook] = await db().select().from(webhookConnections).where(eq(webhookConnections.workspaceId, workspace.id));
  const [connection] = await db().select().from(slackConnections).where(eq(slackConnections.workspaceId, workspace.id));
  if (hook) await db().delete(messages).where(eq(messages.destination, hook.version));
  if (connection) await db().delete(messages).where(eq(messages.destination, connection.version));
  await workspace.remove();
  resetClock();
});

function alert() {
  const id = randomUUID();
  return { sourceId: id, event: {
    id, event: "issue.opened" as const, tool: "mail", domain: "harborlight.example", title: "Incoming mail goes to a new server",
    before: ["10 mx1.mailhost.example"], after: ["10 mail.newhost.example"],
  }, urgent: true, href: "http://localhost:4418/app/sites/harborlight.example" };
}

function posted() {
  return fixture.webCalls.filter(call => call.method === "POST").map(call => call.post!);
}

async function grant(workspaceId: string) {
  const url = new URL((await startSlack(workspaceId))!);
  expect(url.origin).toBe(slackOrigin);
  expect(url.searchParams.get("scope")).toContain("chat:write");
  const state = url.searchParams.get("state")!;
  const destination = url.searchParams.get("redirect_uri")!;
  const response = await fetch(new URL("/oauth/v2/approve", slackOrigin), {
    method: "POST", body: new URLSearchParams({ state, redirect_uri: destination }), redirect: "manual",
  });
  expect(response.status).toBe(303);
  const { searchParams } = new URL(response.headers.get("location")!);
  return { state, code: searchParams.get("code")! };
}

it("checks Slack OAuth state, encrypts the bot token and posts only once per issue", async () => {
  const other = await watchWorkspace();
  try {
    const expired = await grant(workspace.id);
    time += 11 * minute;
    expect(await finishSlack(workspace.id, expired.state, expired.code)).toBe("state");
    const authorization = await grant(workspace.id);
    expect(await finishSlack(other.id, authorization.state, authorization.code)).toBe("state");
    expect(await finishSlack(workspace.id, authorization.state, authorization.code)).toBe("connected");
    expect(await finishSlack(workspace.id, authorization.state, authorization.code)).toBe("state");
    expect(await selectSlackChannel(workspace.id, "bad")).toBe("channel");
    expect(await selectSlackChannel(workspace.id, "C100")).toBe("saved");
    const [row] = await db().select().from(slackConnections).where(eq(slackConnections.workspaceId, workspace.id));
    expect(await selectSlackChannel(workspace.id, "C100")).toBe("saved");
    const [unchanged] = await db().select().from(slackConnections).where(eq(slackConnections.workspaceId, workspace.id));
    expect(unchanged?.version).toBe(row?.version);
    expect(row?.token).not.toContain("fake-slack-");
    expect(unseal(`slack-token:${workspace.id}`, row!.token!)).toMatch(/^fake-slack-/u);
    const notice = alert();
    await queueIntegrations(workspace.id, [notice]);
    await queueIntegrations(workspace.id, [notice]);
    await sendIntegrations();
    await sendIntegrations();
    expect(slack.posts).toMatchObject([{ channel: "C100", text: "Urgent: Incoming mail goes to a new server · harborlight.example" }]);
    expect(JSON.stringify(slack.posts[0]?.blocks)).toContain("Before: 10 mx1.mailhost.example");

    slack.revoke();
    await queueIntegrations(workspace.id, [alert()]);
    await sendIntegrations();
    expect(slack.posts).toHaveLength(1);
    expect(await connectSettings(workspace.id)).toMatchObject({ slack: null, disconnected: true });
  } finally {
    await other.remove();
  }
});

it("encrypts the webhook destination and secret and signs the received bytes with the published example", async () => {
  const configured = await configureWebhook(workspace.id, endpoint);
  expect(configured.state).toBe("saved");
  if (configured.state !== "saved") throw new Error("Fixture webhook unavailable.");
  const [row] = await db().select().from(webhookConnections).where(eq(webhookConnections.workspaceId, workspace.id));
  expect(row?.secret).not.toContain(configured.secret);
  expect(row?.address).not.toContain(endpoint);
  expect(unseal(`webhook-secret:${workspace.id}`, row!.secret)).toBe(configured.secret);
  expect(unseal(`webhook-address:${workspace.id}`, row!.address)).toBe(endpoint);
  expect(JSON.stringify(await connectSettings(workspace.id))).not.toContain(configured.secret);
  const notice = alert();
  await queueIntegrations(workspace.id, [notice]);
  expect(await sendIntegrations()).toBe(1);
  const [delivery] = posted();
  expect(delivery).toBeDefined();
  expect(JSON.parse(delivery!.body)).toEqual(notice.event);
  const headers = new Headers({ "x-mettles-timestamp": delivery!.timestamp!, "x-mettles-signature": delivery!.signature! });
  const source = "data:text/javascript;base64," + Buffer.from(webhookVerificationExample).toString("base64");
  const { verifyMettles } = await import(/* @vite-ignore */ source);
  expect(verifyMettles(Buffer.from(delivery!.body), headers, configured.secret, time)).toBe(true);
  expect(verifyMettles(Buffer.from(delivery!.body + " "), headers, configured.secret, time)).toBe(false);
  expect(verifyMettles(Buffer.from(delivery!.body), headers, configured.secret, time + 6 * minute)).toBe(false);
});

it("re-resolves on retry, refuses a non-public DNS answer, and does not follow redirects", async () => {
  expect(await postWebhook({ url: "https://127.0.0.1/internal", body: "{}", timestamp: "2250000000",
    signature: "sha256=" + "0".repeat(64) })).toEqual({ reason: "refused" });
  await configureWebhook(workspace.id, endpoint);
  fixture.web(receiver, "/receive-mettles", { status: 307, headers: { location: "https://127.0.0.1/internal" } });
  const notice = alert();
  await queueIntegrations(workspace.id, [notice]);
  expect(await sendIntegrations()).toBe(1);
  expect(fixture.webCalls).toMatchObject([{ host: receiver, path: "/receive-mettles", method: "POST" }]);
  const first = posted()[0]!;
  expect(await sendIntegrations()).toBe(0);
  time += minute;
  fixture.dns(receiver, "AAAA", { answers: [{ type: "AAAA", name: receiver, data: "::1" }] });
  expect(await sendIntegrations()).toBe(1);
  expect(posted()).toHaveLength(1);
  time += 2 * minute - 1;
  expect(await sendIntegrations()).toBe(0);
  time += 1;
  fixture.dns(receiver, "AAAA", { answers: [] });
  fixture.web(receiver, "/receive-mettles", { status: 503 });
  expect(await sendIntegrations()).toBe(1);
  const second = posted()[1]!;
  expect(second.body).toBe(first.body);
  expect(second.timestamp).not.toBe(first.timestamp);
  time += 24 * 60 * minute;
  await retryMessages();
  expect(await sendIntegrations()).toBe(0);
  expect((await connectSettings(workspace.id)).webhook?.delivery).toMatchObject({ tried: 3, pending: false, sentAt: null, expiredFailure: true });
  fixture.web(receiver, "/receive-mettles", { status: 204 });
  await queueIntegrations(workspace.id, [alert()]);
  expect(await sendIntegrations()).toBe(1);
  expect((await connectSettings(workspace.id)).webhook?.delivery).toMatchObject({ tried: 1, sentAt: now(), expiredFailure: true });
});

it("sends fake email while a webhook receiver is still waiting", async () => {
  await configureWebhook(workspace.id, endpoint);
  let running!: () => void;
  let release!: () => void;
  const begun = new Promise<void>(done => { running = done; });
  const wait = new Promise<void>(done => { release = done; });
  fixture.web(receiver, "/receive-mettles", { stream: response => {
    running();
    void wait.then(() => response.end());
  } });
  await queueIntegrations(workspace.id, [alert()]);
  await queueEmail("integration-independent-email", "alert", { to: email, subject: "Fixture", text: "Fixture", html: "<p>Fixture</p>" });
  const outbound = sendIntegrations();
  try {
    await begun;
    expect(await retryMessages()).toBe(1);
    const [row] = await db().select().from(messages).where(and(eq(messages.destination, email), eq(messages.kind, "alert")));
    expect(row?.sentAt).toEqual(now());
    expect((await connectSettings(workspace.id)).webhook?.delivery).toMatchObject({ pending: true, sentAt: null });
  } finally {
    release();
    await outbound;
  }
});

it("cancels an unsent opening when it recovers and discards muted notifications before delivery", async () => {
  await configureWebhook(workspace.id, endpoint);
  fixture.web(receiver, "/receive-mettles", { status: 503 });
  const opening = alert();
  await queueIntegrations(workspace.id, [opening]);
  expect(await sendIntegrations()).toBe(1);
  expect(posted()).toHaveLength(1);
  await queueIntegrations(workspace.id, [{ ...opening, event: { ...opening.event, id: randomUUID(), event: "issue.fixed" } }]);
  time += 2 * minute;
  expect(await sendIntegrations()).toBe(0);
  expect(posted()).toHaveLength(1);
  expect((await connectSettings(workspace.id)).webhook?.delivery).toMatchObject({ pending: false, expiredFailure: false });

  await queueIntegrations(workspace.id, [{ ...alert(), context: { category: "mail_dns" } }]);
  await updateAlertSettings(workspace.id, { enabled: ["security"], from: "", until: "" });
  expect(await sendIntegrations()).toBe(1);
  expect(posted()).toHaveLength(1);
});

it("retries a known Slack refusal without reposting after an accepted delivery loses its response", async () => {
  const auth = await grant(workspace.id);
  expect(await finishSlack(workspace.id, auth.state, auth.code)).toBe("connected");
  expect(await selectSlackChannel(workspace.id, "C100")).toBe("saved");
  await queueIntegrations(workspace.id, [alert()]);
  slack.nextDelivery("rate-limited");
  await sendIntegrations();
  expect(slack.posts).toHaveLength(0);
  time += minute;
  await sendIntegrations();
  expect(slack.posts).toHaveLength(1);

  await queueIntegrations(workspace.id, [alert()]);
  slack.nextDelivery("no-acknowledgement");
  await sendIntegrations();
  expect(slack.posts).toHaveLength(2);
  expect((await connectSettings(workspace.id)).slack?.delivery).toMatchObject({ pending: false, unconfirmed: true });
  time += 3 * minute;
  await sendIntegrations();
  expect(slack.posts).toHaveLength(2);

  const leased = alert();
  await queueIntegrations(workspace.id, [leased]);
  await db().update(messages).set({ leaseUntil: now(), tries: 1 })
    .where(and(eq(messages.workspaceId, workspace.id), eq(messages.kind, "slack"), isNotNull(messages.payload)));
  await retryMessages();
  await sendIntegrations();
  expect(slack.posts).toHaveLength(2);
  expect((await connectSettings(workspace.id)).slack?.delivery).toMatchObject({ pending: false, unconfirmed: true });
});

it("does not repeat an acknowledged Slack post after the receipt write fails", async () => {
  const auth = await grant(workspace.id);
  expect(await finishSlack(workspace.id, auth.state, auth.code)).toBe("connected");
  expect(await selectSlackChannel(workspace.id, "C100")).toBe("saved");
  await queueIntegrations(workspace.id, [alert()]);
  const writeReceipt = vi.spyOn(outboxRepo, "finishMessage").mockRejectedValueOnce(new Error("Fixture receipt write failure"));
  try {
    await sendIntegrations();
    expect(slack.posts).toHaveLength(1);
    time += 2 * minute;
    await retryMessages();
    await sendIntegrations();
    expect(slack.posts).toHaveLength(1);
    expect((await connectSettings(workspace.id)).slack?.delivery).toMatchObject({ pending: false, unconfirmed: true });
  } finally {
    writeReceipt.mockRestore();
  }
});

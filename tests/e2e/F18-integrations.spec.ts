import { createHmac, randomUUID } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type APIRequestContext, type Browser, type Page, type TestInfo } from "@playwright/test";
import postgres from "postgres";
import { payForSites, reviewSites, sitesAccount, sitesOrigin } from "../setup/sites-browser";

const settings = sitesOrigin + "/app/settings/connect";
const control = "http://127.0.0.1:4413";
const fixtureHeaders = { "x-checker-token": "test-checker-token-at-least-32-characters" };
const tasksHeaders = { "x-tasks-token": "test-tasks-token-at-least-32-characters-ok" };

type FakePost = {
  channel: string; text: string;
  blocks: Array<{ type: string; text?: { text: string }; elements?: Array<{ text: { text: string }; url: string }> }>;
};
type FakeWebhook = { body: string; timestamp: string; signature: string };

async function controlPost(request: APIRequestContext, path: string) {
  expect((await request.post(control + path, { headers: fixtureHeaders })).status()).toBe(204);
}

async function slackPosts(request: APIRequestContext): Promise<FakePost[]> {
  const response = await request.get(control + "/slack-fixture/messages", { headers: fixtureHeaders });
  expect(response.status()).toBe(200);
  return response.json();
}

async function webhooks(request: APIRequestContext): Promise<FakeWebhook[]> {
  const response = await request.get(control + "/webhook-fixture/messages", { headers: fixtureHeaders });
  expect(response.status()).toBe(200);
  return response.json();
}

async function tick(request: APIRequestContext) {
  expect((await request.post("http://localhost:4411/tick", { headers: tasksHeaders })).status()).toBe(200);
}

async function mailWith(address: string, subject: string) {
  const directory = process.env.METTLES_E2E_MAIL!;
  let result: { to: string; subject: string; text: string } | undefined;
  await expect.poll(async () => {
    for (const file of (await readdir(directory)).filter(name => name.endsWith(".json"))) {
      const mail = JSON.parse(await readFile(join(directory, file), "utf8"));
      if (mail.to === address && mail.subject === subject) result = mail;
    }
    return Boolean(result);
  }).toBe(true);
  return result!;
}

async function connectSlack(page: Page) {
  await page.getByRole("button", { name: "Connect Slack", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Approve the test Slack connection" })).toBeVisible();
  await page.getByRole("button", { name: "Allow", exact: true }).click();
  await expect(page.getByText("Connected to the Agency workspace", { exact: true })).toBeVisible();
  await page.getByLabel("Send alerts to", { exact: true }).selectOption("C100");
  await page.getByRole("button", { name: "Save channel", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Slack channel saved.");
  await expect(page.getByLabel("Send alerts to", { exact: true })).toHaveValue("C100");
}

async function capture(page: Page, info: TestInfo, name: string) {
  if (process.env.METTLES_F18_CAPTURE !== "1") return;
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: info.outputPath(`${name}-${info.project.name}.png`), fullPage: true, scale: "css" });
}

async function slackPreview(browser: Browser, info: TestInfo, post: FakePost) {
  if (process.env.METTLES_F18_CAPTURE !== "1") return;
  const page = await browser.newPage({ viewport: { width: info.project.name === "phone" ? 390 : 680, height: 760 } });
  try {
    await page.setContent(`<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"></head>
      <body style="margin:0;color:#16181d;background:#fff;font:17px/1.5 system-ui">
      <main style="margin:24px auto;max-width:590px;padding:12px 24px">
      <header><strong>#client-sites</strong></header>
      <article style="display:flex;gap:12px;margin-top:18px">
        <span aria-hidden="true" style="background:#2347c5;color:#fff;border-radius:8px;flex:0 0 40px;height:40px;display:grid;place-items:center;font-weight:800;font-size:23px">m</span>
        <div style="min-width:0"><strong>Mettles</strong><h1 style="font-size:19px;line-height:1.3;margin:5px 0 8px"></h1>
        <div id="message-text"></div><div id="message-actions" style="display:flex;gap:10px;flex-wrap:wrap"></div></div>
      </article></main></body></html>`);
    await page.evaluate(({ title, blocks }) => {
      document.querySelector("h1")!.textContent = title;
      for (const block of blocks) {
        if (block.type === "section" && block.text) {
          const paragraph = document.createElement("p");
          paragraph.style.whiteSpace = "pre-line";
          if (block.text.text.startsWith("Before:") || block.text.text.startsWith("Now:")) paragraph.style.fontFamily = "monospace";
          paragraph.textContent = block.text.text;
          document.querySelector("#message-text")!.append(paragraph);
        }
        for (const item of block.elements ?? []) {
          const link = document.createElement("a");
          link.textContent = item.text.text;
          link.href = item.url;
          link.style.cssText = "display:inline-flex;padding:8px 11px;border:1px solid #767d8f;border-radius:7px;color:#16181d;text-decoration:none;";
          document.querySelector("#message-actions")!.append(link);
        }
      }
    }, { title: post.text, blocks: post.blocks });
    await capture(page, info, "SlackAlert");
  } finally {
    await page.close();
  }
}

test("connects fake Slack, sends one signed webhook and one Slack alert, and keeps email working after revocation", async ({ page, request, browser }, info) => {
  test.setTimeout(70_000);
  const account = await sitesAccount(page, info.project.name === "phone" ? "192.0.2.181" : "192.0.2.182");
  await payForSites(page, "Solo");
  await controlPost(request, "/slack-fixture/reset");
  const recipient = `f18-${randomUUID().slice(0, 9)}@alerts.example`;
  await page.goto(sitesOrigin + "/app/settings/alerts");
  await page.getByLabel("Email address", { exact: true }).fill(recipient);
  await page.getByRole("button", { name: "Add email address" }).click();
  const invite = await mailWith(recipient, "Confirm your Mettles alerts");
  const address = invite.text.split("\n").find(line => line.startsWith("Confirm alerts: "))?.slice("Confirm alerts: ".length);
  await page.goto(address!);
  await page.getByRole("button", { name: "Confirm alerts", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Email alerts confirmed");

  await page.goto(settings);
  await connectSlack(page);
  await page.getByRole("button", { name: "Send a test", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Test alert queued.");
  await tick(request);
  expect(await slackPosts(request)).toMatchObject([{ text: "Mettles test alert", channel: "C100" }]);
  await page.getByRole("button", { name: "Disconnect", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Slack disconnected.");
  await connectSlack(page);

  await page.getByLabel("Address", { exact: true }).focus();
  await page.keyboard.press("Tab");
  const saveWebhook = page.getByRole("button", { name: "Save webhook" });
  await expect(saveWebhook).toBeFocused();
  await expect(saveWebhook).toHaveCSS("outline-style", "solid");
  await page.getByLabel("Address", { exact: true }).fill("https://beta.example/receive-mettles");
  await saveWebhook.click();
  await expect(page.getByRole("status").filter({ hasText: "Webhook saved" })).toBeVisible();
  const secret = await page.getByTestId("webhook-secret").innerText();
  expect(secret).toMatch(/^[A-Za-z0-9_-]{43}$/u);
  await page.reload();
  await expect(page.getByTestId("webhook-secret")).toHaveCount(0);
  expect(await page.content()).not.toContain(secret);
  await page.getByText("Verify the signature", { exact: true }).click();
  await expect(page.getByLabel("Webhook verification example")).toContainText("timingSafeEqual");
  await page.getByText("Verify the signature", { exact: true }).click();
  await capture(page, info, "Connect");

  const previousMessages = (await webhooks(request)).length;
  const sql = postgres(process.env.TEST_DATABASE_URL!, { max: 1 });
  try {
    await controlPost(request, "/mx/normal");
    await page.goto(sitesOrigin + "/app/sites/add");
    await reviewSites(page, "alpha.example");
    await page.getByRole("button", { name: "Watch 1 site" }).click();
    await expect(page).toHaveURL(sitesOrigin + "/app/sites");
    const [record] = await sql`select monitors.id from monitors join workspaces on workspaces.id = monitors.workspace_id
      join users on users.id = workspaces.owner_id join sites on sites.id = monitors.site_id
      where users.email = ${account} and sites.domain = 'alpha.example' and monitors.kind = 'records'`;
    expect(record).toBeDefined();
    await tick(request);
    await controlPost(request, "/mx/changed");
    await sql`update monitors set next_at = now() where id = ${record!.id}`;
    await tick(request);
    const confirmed = await sql`update baselines set candidate_at = now() - interval '4 minutes'
      where monitor_id = ${record!.id} and signal = 'mx' and candidate_at is not null returning signal`;
    expect(confirmed).toHaveLength(1);
    await sql`update monitors set next_at = now() where id = ${record!.id}`;
    await tick(request);
    await tick(request);
    await mailWith(recipient, "Urgent: alpha.example");
    const [, opened] = await slackPosts(request);
    expect(opened).toMatchObject({ channel: "C100", text: "Urgent: Incoming mail goes to a new server · alpha.example" });
    expect(await slackPosts(request)).toHaveLength(2);
    expect(JSON.stringify(opened?.blocks)).toContain("This was expected");
    await slackPreview(browser, info, opened!);

    const deliveries = (await webhooks(request)).slice(previousMessages);
    expect(deliveries).toHaveLength(1);
    const [received] = deliveries;
    expect(JSON.parse(received!.body)).toMatchObject({
      id: expect.stringMatching(/^[0-9a-f-]{36}$/u), event: "issue.opened", domain: "alpha.example", tool: "mail",
      title: "Incoming mail goes to a new server", before: ["10 beta.example"], after: ["10 gamma.example"],
    });
    const digest = createHmac("sha256", secret).update(received!.timestamp + ".").update(received!.body).digest("hex");
    expect(received!.signature).toBe("sha256=" + digest);

    await controlPost(request, "/slack-fixture/revoke");
    await controlPost(request, "/webhook-fixture/fail");
    await controlPost(request, "/mx/normal");
    await sql`update monitors set next_at = now() where id = ${record!.id}`;
    await tick(request);
    await mailWith(recipient, "Fixed: alpha.example");
    await page.goto(settings);
    await expect(page.getByRole("heading", { name: "Slack is disconnected" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Reconnect Slack" })).toBeVisible();
    await expect(page.getByText("The last delivery failed. We’ll try again.", { exact: true })).toBeVisible();
    expect(await slackPosts(request)).toHaveLength(2);
    const expired = await sql`update messages set created_at = now() - interval '1 day'
      from webhook_connections, workspaces, users where messages.kind = 'webhook' and messages.payload is not null
      and messages.destination = webhook_connections.version::text and webhook_connections.workspace_id = workspaces.id
      and workspaces.owner_id = users.id and users.email = ${account} returning messages.key`;
    expect(expired).toHaveLength(1);
    await tick(request);
    await page.reload();
    await expect(page.getByText("A delivery failed. We stopped retrying after a day.", { exact: true })).toBeVisible();
    await capture(page, info, "States2");
  } finally {
    await controlPost(request, "/mx/default");
    await controlPost(request, "/slack-fixture/reset");
    await controlPost(request, "/webhook-fixture/default");
    await sql.end();
  }
});

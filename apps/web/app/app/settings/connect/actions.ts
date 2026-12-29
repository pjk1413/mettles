"use server";

import { configureWebhook, disconnectSlack, selectSlackChannel, startSlack, testSlack } from "@mettles/core/integrations";
import { notFound, redirect } from "next/navigation";
import { accountRequest } from "../../../auth-session";
import { billingViewer } from "../../../billing-viewer";

export type WebhookFormState = { error?: string; secret?: string };
const root = "/app/settings/connect";

async function actionViewer() {
  if (!await accountRequest()) notFound();
  return billingViewer(root);
}

export async function connectSlack() {
  const { workspaceId } = await actionViewer();
  const authorization = await startSlack(workspaceId);
  redirect(authorization ?? root + "?message=unavailable");
}

export async function saveSlackChannel(form: FormData) {
  const { workspaceId } = await actionViewer();
  const id = form.get("channel");
  const result = typeof id === "string" && id.length <= 64 ? await selectSlackChannel(workspaceId, id) : "channel";
  redirect(`${root}?message=${result === "saved" ? "channel-saved" : result}`);
}

export async function removeSlack() {
  const { workspaceId } = await actionViewer();
  await disconnectSlack(workspaceId);
  redirect(root + "?message=removed");
}

export async function sendSlackTest() {
  const { workspaceId } = await actionViewer();
  const queued = await testSlack(workspaceId);
  redirect(root + (queued ? "?message=test" : "?message=unavailable"));
}

export async function saveWebhookAction(_state: WebhookFormState, form: FormData): Promise<WebhookFormState> {
  const { workspaceId } = await actionViewer();
  const result = await configureWebhook(workspaceId, form.get("address"));
  if (result.state === "saved") return { secret: result.secret };
  return { error: result.state === "plan" ? "Choose a Watch plan to add a webhook." : "Enter an HTTPS address with no credentials, port or fragment." };
}

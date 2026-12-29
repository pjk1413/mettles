import { randomBytes, randomUUID } from "node:crypto";
import { workspacePlan } from "../billing";
import { latestIntegrationDelivery, queueOutgoingIntegration } from "../outbox";
import { checkDigest, env, now, seal, unseal } from "../providers";
import { SlackError, slackProvider, type SlackChannel } from "../providers/slack";
import { inWorkspaceTransaction } from "../workspaces";
import {
  chooseSlackChannel, deleteSlack, deleteSlackState, markSlackGone, recordSlackState, saveSlack, saveWebhook,
  slackFor, trimSlackStates, useSlackState, webhookFor,
} from "./repo";
import { integrationKey, sendIntegrationTest } from "./service-send";
import { oauthState, oauthValue, webhookAddress } from "./types";

export async function startSlack(workspaceId: string) {
  const slack = slackProvider();
  if (!slack) return null;
  return inWorkspaceTransaction(workspaceId, async () => {
    if (await workspacePlan(workspaceId) === "check") return null;
    const state = randomBytes(32).toString("base64url");
    await recordSlackState(workspaceId, checkDigest("slack-state", state), new Date(now().getTime() + 600_000));
    return slack.authorize(state);
  });
}

export async function finishSlack(workspaceId: string, state: unknown, code: unknown) {
  const nonce = oauthState.safeParse(state);
  const grant = oauthValue.safeParse(code);
  const slack = slackProvider();
  if (!nonce.success || !slack) return "state";
  const digest = checkDigest("slack-state", nonce.data);
  if (!await useSlackState(workspaceId, digest, now())) return "state";
  if (!grant.success) {
    await deleteSlackState(workspaceId, digest);
    return "declined";
  }
  if (await workspacePlan(workspaceId) === "check") {
    await deleteSlackState(workspaceId, digest);
    return "plan";
  }
  let installation: Awaited<ReturnType<typeof slack.connect>>;
  try {
    installation = await slack.connect(grant.data);
  } catch {
    await deleteSlackState(workspaceId, digest);
    return "unavailable";
  }
  return inWorkspaceTransaction(workspaceId, async () => {
    if (!await deleteSlackState(workspaceId, digest)) return "state";
    if (await workspacePlan(workspaceId) === "check") return "plan";
    await saveSlack({
      workspaceId, version: randomUUID(), token: seal(`slack-token:${workspaceId}`, installation.token),
      teamId: installation.teamId, teamName: installation.teamName,
    });
    return "connected";
  });
}

export async function selectSlackChannel(workspaceId: string, channelId: string) {
  const current = await slackFor(workspaceId);
  const slack = slackProvider();
  if (!current?.token || !slack || await workspacePlan(workspaceId) === "check") return "missing";
  let channel: SlackChannel | undefined;
  try {
    const token = unseal(`slack-token:${workspaceId}`, current.token);
    channel = (await slack.channels(token)).find(item => item.id === channelId);
  } catch (error) {
    if (error instanceof SlackError && error.disconnected) await markSlackGone(workspaceId, current.version, now());
    return "unavailable";
  }
  if (!channel) return "channel";
  return inWorkspaceTransaction(workspaceId, async () => {
    if (await workspacePlan(workspaceId) === "check") return "missing";
    const version = current.channelId === channel.id ? current.version : randomUUID();
    return await chooseSlackChannel(workspaceId, current.version, version, channel) ? "saved" : "missing";
  });
}

export function disconnectSlack(workspaceId: string) {
  return inWorkspaceTransaction(workspaceId, async () => {
    await deleteSlackState(workspaceId);
    await deleteSlack(workspaceId);
  });
}

export async function testSlack(workspaceId: string) {
  const key = await inWorkspaceTransaction(workspaceId, async () => {
    if (!slackProvider() || await workspacePlan(workspaceId) === "check") return null;
    const slack = await slackFor(workspaceId);
    if (!slack?.token || !slack.channelId) return null;
    const id = randomUUID();
    const messageKey = integrationKey("slack", workspaceId, slack.version, id);
    await queueOutgoingIntegration(messageKey, "slack", slack.version, {
      event: { id, event: "issue.opened", domain: null, tool: "test", title: "Mettles test alert", before: [], after: [] },
      urgent: false, href: new URL("/app/settings/connect", env().WEB_URL).href,
    }, undefined, { workspaceId });
    return messageKey;
  });
  if (!key) return false;
  await sendIntegrationTest(key);
  return true;
}

export async function configureWebhook(workspaceId: string, input: unknown) {
  const address = webhookAddress.safeParse(input);
  if (!address.success) return { state: "invalid" as const };
  return inWorkspaceTransaction(workspaceId, async () => {
    if (await workspacePlan(workspaceId) === "check") return { state: "plan" as const };
    const secret = randomBytes(32).toString("base64url");
    await saveWebhook({
      workspaceId, version: randomUUID(), address: seal(`webhook-address:${workspaceId}`, address.data),
      secret: seal(`webhook-secret:${workspaceId}`, secret),
    });
    return { state: "saved" as const, secret };
  });
}

export async function connectSettings(workspaceId: string) {
  const [plan, connection, webhook] = await Promise.all([workspacePlan(workspaceId), slackFor(workspaceId), webhookFor(workspaceId)]);
  const provider = slackProvider();
  let channels: SlackChannel[] = [];
  let disconnected = Boolean(connection?.disconnectedAt);
  let unavailable = false;
  if (plan !== "check" && provider && connection?.token) {
    try {
      channels = await provider.channels(unseal(`slack-token:${workspaceId}`, connection.token));
    } catch (error) {
      disconnected = error instanceof SlackError && error.disconnected;
      unavailable = !disconnected;
      if (disconnected) await markSlackGone(workspaceId, connection.version, now());
    }
  }
  const [slackDelivery, webhookDelivery] = await Promise.all([
    connection ? latestIntegrationDelivery("slack", connection.version) : undefined,
    webhook ? latestIntegrationDelivery("webhook", webhook.version) : undefined,
  ]);
  return {
    allowed: plan !== "check", slackAvailable: Boolean(provider), disconnected, unavailable, channels,
    slack: connection?.token && !disconnected ? {
      teamName: connection.teamName, channelId: connection.channelId, channelName: connection.channelName, delivery: slackDelivery,
    } : null,
    webhook: webhook ? { delivery: webhookDelivery } : null,
  };
}

export function purgeSlackStates() {
  return trimSlackStates(now());
}

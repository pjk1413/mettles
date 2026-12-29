import { and, eq, gt, isNotNull, isNull, lte } from "drizzle-orm";
import { alertSettings } from "../alerts/schema";
import { forms } from "../forms/schema";
import { jobs } from "../jobs/schema";
import { db } from "../providers";
import { sites } from "../sites/schema";
import { issues } from "../watching/schema";
import { slackConnections, slackStates, webhookConnections } from "./schema";
import type { AlertContext } from "./types";

type SlackRow = typeof slackConnections.$inferInsert;
type WebhookRow = typeof webhookConnections.$inferInsert;

export async function recordSlackState(workspaceId: string, digest: string, expiresAt: Date) {
  await db().insert(slackStates).values({ workspaceId, digest, expiresAt }).onConflictDoUpdate({
    target: slackStates.workspaceId, set: { digest, expiresAt, usedAt: null },
  });
}

export async function useSlackState(workspaceId: string, digest: string, at: Date) {
  const rows = await db().update(slackStates).set({ usedAt: at }).where(and(eq(slackStates.workspaceId, workspaceId),
    eq(slackStates.digest, digest), isNull(slackStates.usedAt), gt(slackStates.expiresAt, at),
  )).returning({ workspaceId: slackStates.workspaceId });
  return rows.length === 1;
}

export async function deleteSlackState(workspaceId: string, digest?: string) {
  const rows = await db().delete(slackStates).where(and(eq(slackStates.workspaceId, workspaceId),
    digest ? and(eq(slackStates.digest, digest), isNotNull(slackStates.usedAt)) : undefined,
  )).returning({ workspaceId: slackStates.workspaceId });
  return rows.length === 1;
}

export async function trimSlackStates(at: Date) {
  return (await db().delete(slackStates).where(lte(slackStates.expiresAt, at))).count;
}

export async function slackFor(workspaceId: string) {
  const [row] = await db().select().from(slackConnections).where(eq(slackConnections.workspaceId, workspaceId));
  return row;
}

export async function currentSlack(version: string) {
  const [row] = await db().select().from(slackConnections).where(and(eq(slackConnections.version, version),
    isNotNull(slackConnections.token), isNotNull(slackConnections.channelId)));
  return row;
}

export async function saveSlack(row: SlackRow) {
  await db().insert(slackConnections).values(row).onConflictDoUpdate({
    target: slackConnections.workspaceId,
    set: { ...row, channelId: null, channelName: null, disconnectedAt: null },
  });
}

export async function chooseSlackChannel(workspaceId: string, version: string, nextVersion: string, channel: { id: string; name: string }) {
  const rows = await db().update(slackConnections).set({ version: nextVersion, channelId: channel.id, channelName: channel.name })
    .where(and(eq(slackConnections.workspaceId, workspaceId), eq(slackConnections.version, version), isNotNull(slackConnections.token)))
    .returning({ id: slackConnections.workspaceId });
  return rows.length === 1;
}

export async function markSlackGone(workspaceId: string, version: string, at: Date) {
  await db().update(slackConnections).set({ token: null, disconnectedAt: at })
    .where(and(eq(slackConnections.workspaceId, workspaceId), eq(slackConnections.version, version)));
}

export async function deleteSlack(workspaceId: string) {
  await db().delete(slackConnections).where(eq(slackConnections.workspaceId, workspaceId));
}

export async function webhookFor(workspaceId: string) {
  const [row] = await db().select().from(webhookConnections).where(eq(webhookConnections.workspaceId, workspaceId));
  return row;
}

export async function currentWebhook(version: string) {
  const [row] = await db().select().from(webhookConnections).where(eq(webhookConnections.version, version));
  return row;
}

export async function saveWebhook(row: WebhookRow) {
  await db().insert(webhookConnections).values(row).onConflictDoUpdate({ target: webhookConnections.workspaceId, set: row });
}

export async function integrationAllowed(workspaceId: string, context: AlertContext, opening: boolean) {
  const [settings] = await db().select({ disabled: alertSettings.disabled }).from(alertSettings)
    .where(eq(alertSettings.workspaceId, workspaceId));
  const disabled: string[] = settings?.disabled ?? ["security"];
  if (disabled.includes(context.category)) return false;
  if (context.siteId) {
    const [site] = await db().select({ paused: sites.pausedAt }).from(sites)
      .where(and(eq(sites.workspaceId, workspaceId), eq(sites.id, context.siteId)));
    if (!site || site.paused) return false;
  }
  if (context.issueId) {
    const [issue] = await db().select({ closed: issues.closedAt, end: issues.closedAs }).from(issues)
      .where(and(eq(issues.workspaceId, workspaceId), eq(issues.id, context.issueId)));
    if (!issue || (opening ? issue.closed : issue.end !== "fixed")) return false;
  }
  if (context.jobId) {
    const [job] = await db().select({ paused: jobs.alertsPausedAt, late: jobs.lateDueAt }).from(jobs)
      .where(and(eq(jobs.workspaceId, workspaceId), eq(jobs.id, context.jobId)));
    if (!job || job.paused || (opening ? job.late?.getTime() !== context.due : job.late)) return false;
  }
  if (context.formId) {
    const [form] = await db().select({ paused: forms.pausedAt, issue: forms.issueAt }).from(forms)
      .where(and(eq(forms.workspaceId, workspaceId), eq(forms.id, context.formId)));
    if (!form || form.paused || (opening ? form.issue?.getTime() !== context.due : form.issue)) return false;
  }
  return true;
}

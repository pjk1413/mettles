import { and, asc, eq, gt, inArray, isNotNull, isNull, lte, ne, or, sql } from "drizzle-orm";
import { subscriptions, workingThrough } from "../billing/schema";
import { messages } from "../outbox/schema";
import { db } from "../providers";
import { sites } from "../sites/schema";
import { changes, issues, monitors, watchRuns } from "../watching/schema";
import { alertDeliveries, alertRecipients, alertSettings } from "./schema";

const alertKinds = inArray(changes.kind, ["opened", "reminder", "fixed"]);
const monitorJoin = and(eq(monitors.id, changes.monitorId), eq(monitors.workspaceId, changes.workspaceId));
const siteJoin = and(eq(sites.id, monitors.siteId), eq(sites.workspaceId, changes.workspaceId));
const issueJoin = and(eq(issues.id, changes.issueId), eq(issues.workspaceId, changes.workspaceId));

const verifiedRun = (at: Date) => or(
  isNull(changes.runId), eq(watchRuns.state, "ready"),
  and(eq(watchRuns.state, "suspect"), lte(watchRuns.startedAt, new Date(at.getTime() - 5 * 60_000)),
    or(ne(issues.signal, "availability"), gt(monitors.availabilityVerifiedAt, watchRuns.finishedAt))),
);

// A still-open security issue stays eligible for the day its owner enables the channel.
const canProcessSecurity = or(
  ne(issues.signal, "security"),
  isNotNull(issues.closedAt),
  sql`not coalesce(${alertSettings.disabled} @> '["security"]'::jsonb, true)`,
);

export async function workspacesWithAlertWork(at: Date) {
  const newEvents = await db().selectDistinct({ workspaceId: changes.workspaceId })
    .from(changes).innerJoin(issues, issueJoin).innerJoin(monitors, monitorJoin)
    .leftJoin(watchRuns, eq(changes.runId, watchRuns.id))
    .leftJoin(alertSettings, eq(alertSettings.workspaceId, changes.workspaceId))
    .innerJoin(subscriptions, eq(subscriptions.workspaceId, changes.workspaceId))
    .where(and(isNull(changes.alertsProcessedAt), alertKinds, canProcessSecurity, verifiedRun(at), workingThrough(at)));
  const pending = await db().selectDistinct({ workspaceId: alertDeliveries.workspaceId }).from(alertDeliveries)
    .innerJoin(subscriptions, eq(subscriptions.workspaceId, alertDeliveries.workspaceId))
    .where(and(isNull(alertDeliveries.messageKey), isNull(alertDeliveries.dismissedAt), workingThrough(at)));
  return [...new Set([...newEvents, ...pending].map(row => row.workspaceId))];
}

export function newAlertEvents(workspaceId: string, at: Date) {
  return db().select({ change: changes, issue: issues, domain: sites.domain, pausedAt: sites.pausedAt, siteId: sites.id })
    .from(changes).innerJoin(issues, issueJoin).innerJoin(monitors, monitorJoin).innerJoin(sites, siteJoin)
    .leftJoin(watchRuns, eq(changes.runId, watchRuns.id))
    .leftJoin(alertSettings, eq(alertSettings.workspaceId, changes.workspaceId))
    .where(and(eq(changes.workspaceId, workspaceId), isNull(changes.alertsProcessedAt), alertKinds, canProcessSecurity, verifiedRun(at)))
    .orderBy(asc(changes.occurredAt), asc(changes.id));
}

export async function markAlertEvents(workspaceId: string, ids: string[], at: Date) {
  if (ids.length) await db().update(changes).set({ alertsProcessedAt: at })
    .where(and(eq(changes.workspaceId, workspaceId), inArray(changes.id, ids)));
}

export async function addAlertDeliveries(workspaceId: string, rows: Array<{ recipientId: string; changeId: string; heldAt: Date | null }>) {
  if (rows.length) await db().insert(alertDeliveries).values(rows.map(row => ({ ...row, workspaceId }))).onConflictDoNothing();
}

export function deliveriesWaiting(workspaceId: string) {
  return db().select({
    delivery: alertDeliveries, change: changes, issue: issues, domain: sites.domain, pausedAt: sites.pausedAt, siteId: sites.id,
    recipient: alertRecipients,
  }).from(alertDeliveries)
    .innerJoin(changes, and(eq(changes.id, alertDeliveries.changeId), eq(changes.workspaceId, alertDeliveries.workspaceId)))
    .innerJoin(issues, issueJoin).innerJoin(monitors, monitorJoin).innerJoin(sites, siteJoin)
    .innerJoin(alertRecipients, and(eq(alertRecipients.id, alertDeliveries.recipientId), eq(alertRecipients.workspaceId, alertDeliveries.workspaceId)))
    .where(and(eq(alertDeliveries.workspaceId, workspaceId), isNull(alertDeliveries.messageKey), isNull(alertDeliveries.dismissedAt)))
    .orderBy(asc(changes.occurredAt), asc(changes.id));
}

export type AlertDelivery = Awaited<ReturnType<typeof deliveriesWaiting>>[number];

export async function priorDelivery(workspaceId: string, recipientId: string, issueId: string) {
  const [row] = await db().select({
    sent: sql<boolean>`coalesce(bool_or(${messages.sentAt} is not null), false)`,
    waiting: sql<boolean>`coalesce(bool_or(${messages.payload} is not null and ${messages.sentAt} is null), false)`,
  }).from(alertDeliveries)
    .innerJoin(changes, and(eq(changes.id, alertDeliveries.changeId), eq(changes.workspaceId, alertDeliveries.workspaceId)))
    .innerJoin(messages, eq(messages.key, alertDeliveries.messageKey))
    .where(and(eq(alertDeliveries.workspaceId, workspaceId), eq(alertDeliveries.recipientId, recipientId),
      eq(changes.issueId, issueId), inArray(changes.kind, ["opened", "reminder"]), isNotNull(alertDeliveries.messageKey)));
  return row!;
}

export async function updateDeliveries(
  workspaceId: string, ids: string[], patch: { heldAt: Date } | { dismissedAt: Date } | { messageKey: string },
) {
  if (ids.length) await db().update(alertDeliveries).set(patch)
    .where(and(eq(alertDeliveries.workspaceId, workspaceId), inArray(alertDeliveries.id, ids)));
}

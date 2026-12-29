import { eq, getTableColumns, getTableName, or, sql } from "drizzle-orm";
import type { PgColumn, PgTable, SelectedFields } from "drizzle-orm/pg-core";
import { alertDeliveries, alertLinks, alertRecipients, alertSettings } from "../alerts/schema";
import { billingEvents, subscriptions } from "../billing/schema";
import { forms, formTests, inboundMessages } from "../forms/schema";
import { slackConnections, slackStates, webhookConnections } from "../integrations/schema";
import { checkIns, jobs } from "../jobs/schema";
import { linkPages, linkResults } from "../link-pages/schema";
import { messages } from "../outbox/schema";
import { siteProofs } from "../proofs/schema";
import { db, exportLocalAuthIdentity, fakePaymentProvider } from "../providers";
import { reports } from "../reports/schema";
import { sites } from "../sites/schema";
import { baselines, changes, issues, monitors, observations } from "../watching/schema";
import { workspaces } from "../workspaces/schema";
import { emailLinks, sessions, users } from "./schema";

function ownedTable<T extends PgTable & { workspaceId: PgColumn }>(table: T, names: Array<keyof T["_"]["columns"] & string>) {
  const columns = getTableColumns(table);
  const fields: SelectedFields = Object.fromEntries(names.map(name => [name, columns[name]!]));
  const source: PgTable = table;
  return {
    name: getTableName(table),
    read: (workspaceId: string) => db().select(fields).from(source).where(eq(table.workspaceId, workspaceId)),
  };
}

const workspaceTables = [
  ownedTable(alertDeliveries, ["id", "recipientId", "changeId", "heldAt", "dismissedAt"]),
  ownedTable(alertLinks, ["recipientId", "issueId", "purpose", "expiresAt", "usedAt"]),
  ownedTable(alertRecipients, ["id", "address", "addedAt", "confirmedAt"]),
  ownedTable(alertSettings, ["disabled", "quietStart", "quietEnd"]),
  ownedTable(billingEvents, ["receivedAt"]),
  ownedTable(subscriptions, ["plan", "status", "periodEnd", "cancelAtPeriodEnd", "paidThrough", "graceUntil", "cardLast4", "paidCents"]),
  ownedTable(sites, ["id", "domain", "pausedAt", "dkimSelector", "dkimChangedAt", "addedAt", "manualCheckAt"]),
  ownedTable(monitors, ["id", "siteId", "kind", "linkPageId", "enabled", "nextAt", "lastCheckedAt", "availabilityVerifiedAt", "lastState"]),
  ownedTable(observations, ["id", "monitorId", "signal", "value", "firstSeen", "lastSeen"]),
  ownedTable(baselines, ["monitorId", "signal", "value", "firstSeen", "candidate", "candidateAt", "expectedIssueId"]),
  ownedTable(issues, ["id", "monitorId", "signal", "urgency", "before", "after", "openedAt", "closedAt", "closedAs", "reminders"]),
  ownedTable(changes, ["id", "monitorId", "issueId", "alertsProcessedAt", "kind", "before", "after", "urgency", "occurredAt", "milestone"]),
  ownedTable(linkPages, ["id", "siteId", "url", "skip", "pageTitle", "lastCheckedAt", "failedAt"]),
  ownedTable(linkResults, ["id", "pageId", "finding", "baselineDomain", "baselineUrl", "accepted", "candidate", "candidateAt", "confirmed", "confirmedAt"]),
  ownedTable(jobs, ["id", "siteId", "name", "schedule", "grace", "createdAt", "alertsPausedAt", "lastCheckInAt", "nextDueAt", "scheduledZone", "lateDueAt"]),
  ownedTable(checkIns, ["id", "jobId", "dueAt", "checkedAt", "missedAt", "recordedAt"]),
  ownedTable(slackStates, ["expiresAt", "usedAt"]),
  ownedTable(slackConnections, ["teamId", "teamName", "channelId", "channelName", "disconnectedAt"]),
  ownedTable(webhookConnections, ["workspaceId"]),
  ownedTable(siteProofs, ["id", "siteId", "status", "method", "startedAt", "provedAt", "firstMissAt", "lastCheckedAt", "nextAt"]),
  ownedTable(forms, ["id", "siteId", "name", "url", "index", "address", "schedule", "scheduleZone", "createdAt",
    "enabledAt", "pausedAt", "nextAt", "nextAttempt", "activeTestId", "lastArrivedAt", "issueAt", "lastManualAt"]),
  ownedTable(formTests, ["id", "formId", "attempt", "status", "sentAt", "deadline", "arrivedAt", "reason"]),
  ownedTable(reports, ["id", "siteId", "sections", "createdAt", "turnedOffAt"]),
];

async function accountTables(workspaceId: string, userId: string, authId: string) {
  const [account, workspace, activeSessions, links, deliveries, receipts, checkouts, auth] = await Promise.all([
    db().select({ id: users.id, email: users.email, confirmedAt: users.confirmedAt }).from(users).where(eq(users.id, userId)),
    db().select({ id: workspaces.id, name: workspaces.name, timeZone: workspaces.timeZone }).from(workspaces).where(eq(workspaces.id, workspaceId)),
    db().select({ expiresAt: sessions.expiresAt }).from(sessions).where(eq(sessions.userId, userId)),
    db().select({ purpose: emailLinks.purpose, expiresAt: emailLinks.expiresAt, usedAt: emailLinks.usedAt }).from(emailLinks)
      .where(eq(emailLinks.userId, userId)),
    db().select({
      kind: messages.kind, destination: sql<string | null>`case when ${messages.kind} not in ('slack','webhook') then ${messages.destination} end`,
      tries: messages.tries, createdAt: messages.createdAt, nextAt: messages.nextAt, sentAt: messages.sentAt, expiredAt: messages.expiredAt,
    }).from(messages).where(or(eq(messages.workspaceId, workspaceId), eq(messages.userId, userId))),
    db().select({ testId: inboundMessages.testId, receivedAt: inboundMessages.receivedAt, matched: inboundMessages.matched }).from(inboundMessages)
      .innerJoin(formTests, eq(formTests.id, inboundMessages.testId)).where(eq(formTests.workspaceId, workspaceId)),
    fakePaymentProvider()?.exportCheckouts(workspaceId) ?? [],
    exportLocalAuthIdentity(authId),
  ]);
  return {
    users: account, workspaces: workspace, sessions: activeSessions, email_links: links, messages: deliveries,
    inbound_messages: receipts, fake_checkouts: checkouts, fake_auth_users: auth,
  };
}

export async function exportAccountTables(workspaceId: string, userId: string, authId: string) {
  const data = await Promise.all(workspaceTables.map(async table => [table.name, await table.read(workspaceId)] as const));
  return { ...Object.fromEntries(data), ...await accountTables(workspaceId, userId, authId) };
}

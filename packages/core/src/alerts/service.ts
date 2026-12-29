import { workspacePlan } from "../billing";
import { queueIntegrations } from "../integrations";
import { queueEmail } from "../outbox";
import { now } from "../providers";
import { inWorkspaceTransaction } from "../workspaces";
import { dnsProviderForSite, type Signal } from "../watching";
import {
  addAlertDeliveries, deliveriesWaiting, markAlertEvents, newAlertEvents, priorDelivery, updateDeliveries,
  workspacesWithAlertWork, type AlertDelivery,
} from "./repo-events";
import { preferences, recipientsFor } from "./repo";
import { alertEmail } from "./service-email";
import { integrationNotice } from "./service-integrations";
import { makeAlertLink } from "./service-links";
import { quietNow, quietRelease } from "./service-time";
import type { AlertKind } from "./types";

function kindFor(signal: Signal): AlertKind {
  if (signal === "certificate" || signal === "redirects" || signal === "availability" || signal === "links" || signal === "security") return signal;
  return "mail_dns";
}

function urgent(item: Pick<AlertDelivery, "change">) {
  return item.change.kind !== "fixed" && item.change.urgency === "now";
}

async function gather(workspaceId: string, disabled: AlertKind[], quiet: boolean, at: Date, release?: Date) {
  const recipients = await recipientsFor(workspaceId);
  const events = await newAlertEvents(workspaceId, at);
  const eligible = events.filter(item => !item.pausedAt && !disabled.includes(kindFor(item.issue.signal)) &&
    (item.change.kind === "fixed" || !item.issue.closedAt));
  const rows = eligible.flatMap(item => recipients.flatMap(recipient =>
      recipient.confirmedAt && recipient.confirmedAt <= item.change.occurredAt
        ? [{ recipientId: recipient.id, changeId: item.change.id, heldAt: quiet && !urgent(item) ? at : null }]
        : [],
    ));
  await addAlertDeliveries(workspaceId, rows);
  await queueIntegrations(workspaceId, eligible.map(item => integrationNotice(item, kindFor(item.issue.signal), release)));
  await markAlertEvents(workspaceId, events.map(({ change }) => change.id), at);
}

async function readyDeliveries(workspaceId: string, disabled: AlertKind[], quiet: boolean, at: Date) {
  const ready: AlertDelivery[] = [];
  const held: string[] = [];
  const dismissed: string[] = [];
  for (const item of await deliveriesWaiting(workspaceId)) {
    const { delivery, issue, change, pausedAt } = item;
    if (!pausedAt && issue.signal === "security" && !issue.closedAt && disabled.includes("security")) continue;
    if (pausedAt || disabled.includes(kindFor(issue.signal)) || (change.kind !== "fixed" && issue.closedAt)) {
      dismissed.push(delivery.id);
      continue;
    }
    if (change.kind === "fixed") {
      if (issue.signal === "links") {
        if (!issue.closedAt) continue;
        if (issue.closedAs !== "fixed") {
          dismissed.push(delivery.id);
          continue;
        }
      }
      const prior = await priorDelivery(workspaceId, delivery.recipientId, issue.id);
      if (!prior.sent) {
        if (!prior.waiting) dismissed.push(delivery.id);
        continue;
      }
    }
    if (quiet && !urgent(item)) {
      if (!delivery.heldAt) held.push(delivery.id);
    } else {
      ready.push(item);
    }
  }
  await updateDeliveries(workspaceId, held, { heldAt: at });
  await updateDeliveries(workspaceId, dismissed, { dismissedAt: at });
  return ready;
}

function groupsBy(rows: AlertDelivery[], key: (row: AlertDelivery) => string) {
  const groups = new Map<string, AlertDelivery[]>();
  for (const row of rows) {
    const index = key(row);
    const entries = groups.get(index) ?? [];
    entries.push(row);
    groups.set(index, entries);
  }
  return [...groups.values()];
}

function groupDeliveries(rows: AlertDelivery[]) {
  return groupsBy(rows, row => row.recipient.id).flatMap(entries => {
    const held = entries.filter(item => item.delivery.heldAt);
    const immediate = entries.filter(item => !item.delivery.heldAt);
    const split = groupsBy(immediate, item => item.change.kind === "fixed" ? "fixed" : "change");
    const normal = split.flatMap(eventRows => {
      if (new Set(eventRows.map(row => row.domain)).size >= 10) return [eventRows];
      return groupsBy(eventRows, item => `${item.change.runId ?? item.issue.id}/${item.domain}/${kindFor(item.issue.signal)}`);
    });
    return held.length ? [held, ...normal] : normal;
  });
}

async function queueGroup(workspaceId: string, group: AlertDelivery[], timeZone: string) {
  const first = group[0]!;
  const recipientId = first.recipient.id;
  const key = `alert/${recipientId}/notice/${first.delivery.id}`;
  const stop = await makeAlertLink(workspaceId, recipientId, "stop");
  const expected = new Map<string, string>();
  for (const item of group) {
    if (item.change.kind !== "fixed" && item.issue.signal !== "links" && !expected.has(item.issue.id)) {
      expected.set(item.issue.id, await makeAlertLink(workspaceId, recipientId, "expected", item.issue.id));
    }
  }
  const dnsSites = new Map(group.filter(item => kindFor(item.issue.signal) === "mail_dns").map(item => [item.siteId, item.domain]));
  const providers = new Map(await Promise.all([...dnsSites].map(async ([siteId, domain]) =>
    [domain, await dnsProviderForSite(workspaceId, siteId)] as const,
  )));
  await queueEmail(key, "alert", alertEmail(group, first.recipient.address, timeZone, stop, expected, providers), undefined, { workspaceId });
  await updateDeliveries(workspaceId, group.map(item => item.delivery.id), { messageKey: key });
}

export async function queueWatchAlerts() {
  let count = 0;
  for (const workspaceId of await workspacesWithAlertWork(now())) {
    count += await inWorkspaceTransaction(workspaceId, async () => {
      if (await workspacePlan(workspaceId) === "check") return 0;
      const settings = await preferences(workspaceId);
      const at = now();
      const quiet = quietNow(settings, at);
      await gather(workspaceId, settings.disabled, quiet, at, quiet ? quietRelease(settings, at) : undefined);
      const rows = await readyDeliveries(workspaceId, settings.disabled, quiet, at);
      const groups = groupDeliveries(rows);
      for (const group of groups) await queueGroup(workspaceId, group, settings.timeZone);
      return groups.length;
    });
  }
  return count;
}

import { and, asc, eq, gt, isNull, lte, or } from "drizzle-orm";
import { db } from "../providers";
import { workspaces } from "../workspaces/schema";
import { alertLinks, alertRecipients, alertSettings } from "./schema";

export async function preferences(workspaceId: string) {
  const [rows] = await db().select({ settings: alertSettings, timeZone: workspaces.timeZone })
    .from(workspaces).leftJoin(alertSettings, eq(workspaces.id, alertSettings.workspaceId))
    .where(eq(workspaces.id, workspaceId));
  return { ...rows?.settings, disabled: rows?.settings?.disabled ?? ["security" as const], timeZone: rows?.timeZone ?? "UTC" };
}

export function recipientsFor(workspaceId: string) {
  return db().select().from(alertRecipients).where(eq(alertRecipients.workspaceId, workspaceId))
    .orderBy(asc(alertRecipients.addedAt), asc(alertRecipients.address));
}

export async function recipientWithAddress(workspaceId: string, address: string) {
  const [row] = await db().select().from(alertRecipients).where(and(
    eq(alertRecipients.workspaceId, workspaceId), eq(alertRecipients.address, address),
  ));
  return row;
}

export async function addRecipient(workspaceId: string, address: string, at: Date) {
  const [row] = await db().insert(alertRecipients).values({ workspaceId, address, addedAt: at }).returning();
  return row!;
}

export async function confirmRecipient(workspaceId: string, recipientId: string, at: Date) {
  const touched = await db().update(alertRecipients).set({ confirmedAt: at }).where(and(
    eq(alertRecipients.workspaceId, workspaceId), eq(alertRecipients.id, recipientId), isNull(alertRecipients.confirmedAt),
  )).returning({ id: alertRecipients.id });
  return Boolean(touched.length);
}

export async function removeRecipient(workspaceId: string, recipientId: string) {
  const touched = await db().delete(alertRecipients).where(and(eq(alertRecipients.workspaceId, workspaceId), eq(alertRecipients.id, recipientId)))
    .returning({ id: alertRecipients.id });
  return Boolean(touched.length);
}

export async function setPreferences(input: typeof alertSettings.$inferInsert) {
  await db().insert(alertSettings).values(input).onConflictDoUpdate({
    target: alertSettings.workspaceId,
    set: { disabled: input.disabled, quietStart: input.quietStart, quietEnd: input.quietEnd },
  });
}

export async function saveAlertLink(input: typeof alertLinks.$inferInsert) {
  await db().insert(alertLinks).values(input);
}

export async function activeAlertLink(hash: string, at: Date) {
  const [row] = await db().select({ link: alertLinks, recipient: alertRecipients }).from(alertLinks)
    .innerJoin(alertRecipients, and(eq(alertRecipients.id, alertLinks.recipientId), eq(alertRecipients.workspaceId, alertLinks.workspaceId)))
    .where(and(eq(alertLinks.hash, hash), isNull(alertLinks.usedAt), or(isNull(alertLinks.expiresAt), gt(alertLinks.expiresAt, at))));
  return row;
}

export async function useAlertLink(workspaceId: string, hash: string, at: Date) {
  await db().update(alertLinks).set({ usedAt: at }).where(and(eq(alertLinks.workspaceId, workspaceId), eq(alertLinks.hash, hash)));
}

export async function purgeAlertLinks(at: Date) {
  const deleted = await db().delete(alertLinks).where(lte(alertLinks.expiresAt, at));
  return deleted.count;
}

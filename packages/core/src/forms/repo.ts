import { and, asc, desc, eq, inArray, isNotNull, isNull, lte, ne, or } from "drizzle-orm";
import { subscriptions, workingThrough } from "../billing/schema";
import { siteProofs } from "../proofs/schema";
import { db } from "../providers";
import { sites } from "../sites/schema";
import { workspaces } from "../workspaces/schema";
import { forms, formTests, inboundMessages } from "./schema";

export type SavedForm = typeof forms.$inferSelect;
export type FormTest = typeof formTests.$inferSelect;
type FormPatch = Partial<Omit<typeof forms.$inferInsert, "id" | "workspaceId" | "siteId" | "address" | "createdAt">>;
const formKey = (workspaceId: string, id: string) => and(eq(forms.workspaceId, workspaceId), eq(forms.id, id));
const siteJoin = and(eq(sites.id, forms.siteId), eq(sites.workspaceId, forms.workspaceId));
const proofJoin = and(eq(siteProofs.siteId, sites.id), eq(siteProofs.workspaceId, sites.workspaceId));

export async function formSite(workspaceId: string, domain: string) {
  const [row] = await db().select({
    siteId: sites.id, domain: sites.domain, pausedAt: sites.pausedAt, status: siteProofs.status,
  }).from(sites).leftJoin(siteProofs, proofJoin).where(and(eq(sites.workspaceId, workspaceId), eq(sites.domain, domain)));
  return row;
}

export async function createForm(values: typeof forms.$inferInsert) {
  const [row] = await db().insert(forms).values(values).returning({ id: forms.id });
  return row!.id;
}

export async function ownedForm(workspaceId: string, id: string, lock = false) {
  const query = db().select({
    form: forms, domain: sites.domain, sitePausedAt: sites.pausedAt, timeZone: workspaces.timeZone, proof: siteProofs.status,
  }).from(forms).innerJoin(sites, siteJoin).leftJoin(siteProofs, proofJoin)
    .innerJoin(workspaces, eq(workspaces.id, forms.workspaceId)).where(formKey(workspaceId, id));
  const [row] = lock ? await query.for("update", { of: forms }) : await query;
  return row;
}

export function workspaceForms(workspaceId: string, siteId?: string) {
  return db().select({ form: forms, domain: sites.domain, proof: siteProofs.status, sitePausedAt: sites.pausedAt }).from(forms)
    .innerJoin(sites, siteJoin).leftJoin(siteProofs, proofJoin)
    .where(and(eq(forms.workspaceId, workspaceId), siteId ? eq(forms.siteId, siteId) : undefined))
    .orderBy(asc(forms.name), asc(forms.id));
}

export async function updateForm(form: Pick<SavedForm, "id" | "workspaceId">, patch: FormPatch) {
  await db().update(forms).set(patch).where(formKey(form.workspaceId, form.id));
}

export async function deleteForm(workspaceId: string, id: string) {
  const rows = await db().delete(forms).where(formKey(workspaceId, id)).returning({ id: forms.id });
  return rows.length === 1;
}

export function formHistory(workspaceId: string, id: string, limit = 30) {
  return db().select().from(formTests).where(and(eq(formTests.workspaceId, workspaceId), eq(formTests.formId, id)))
    .orderBy(desc(formTests.sentAt), desc(formTests.id)).limit(limit);
}

export async function createFormTest(values: typeof formTests.$inferInsert) {
  const [row] = await db().insert(formTests).values(values).returning();
  return row!;
}

export async function readFormTest(workspaceId: string, id: string) {
  const [row] = await db().select().from(formTests).where(and(eq(formTests.workspaceId, workspaceId), eq(formTests.id, id)));
  return row;
}

export async function updateTest(test: FormTest, patch: Partial<Pick<FormTest, "status" | "arrivedAt" | "reason">>) {
  await db().update(formTests).set(patch).where(and(eq(formTests.workspaceId, test.workspaceId), eq(formTests.id, test.id)));
}

export function dueForms(at: Date) {
  return db().select({ workspaceId: forms.workspaceId, formId: forms.id }).from(forms).innerJoin(sites, siteJoin)
    .innerJoin(siteProofs, proofJoin).innerJoin(workspaces, eq(workspaces.id, forms.workspaceId))
    .innerJoin(subscriptions, eq(subscriptions.workspaceId, forms.workspaceId))
    .where(and(isNotNull(forms.enabledAt), isNull(forms.activeTestId), isNull(forms.pausedAt), isNull(sites.pausedAt), eq(siteProofs.status, "proved"),
      workingThrough(at), or(lte(forms.nextAt, at), ne(forms.scheduleZone, workspaces.timeZone)),
    )).orderBy(asc(forms.nextAt), asc(forms.id)).limit(80);
}

export function dueDeadlines(at: Date) {
  return db().select({ id: formTests.id, workspaceId: formTests.workspaceId, formId: formTests.formId }).from(formTests)
    .where(and(inArray(formTests.status, ["sending", "waiting"]), lte(formTests.deadline, at)))
    .orderBy(asc(formTests.deadline), asc(formTests.id)).limit(80);
}

export async function testWithDigest(digest: string) {
  const [match] = await db().select({ test: formTests, address: forms.address }).from(formTests)
    .innerJoin(forms, and(eq(forms.id, formTests.formId), eq(forms.workspaceId, formTests.workspaceId)))
    .where(eq(formTests.digest, digest));
  return match;
}

export async function knownAddress(addresses: string[]) {
  if (!addresses.length) return false;
  const [row] = await db().select({ id: forms.id }).from(forms).where(inArray(forms.address, addresses)).limit(1);
  return Boolean(row);
}

export async function recordInbound(eventDigest: string, receivedAt: Date, testId?: string) {
  const inserted = await db().insert(inboundMessages).values({ eventDigest, receivedAt, testId, matched: Boolean(testId) })
    .onConflictDoNothing().returning({ id: inboundMessages.eventDigest });
  return inserted.length === 1;
}

export async function purgeReceipts(before: Date) {
  return (await db().delete(inboundMessages).where(lte(inboundMessages.receivedAt, before))).count;
}

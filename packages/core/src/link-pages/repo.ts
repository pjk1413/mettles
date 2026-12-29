import { and, asc, eq, notInArray, sql } from "drizzle-orm";
import { db } from "../providers";
import { sites } from "../sites/schema";
import { monitors } from "../watching/schema";
import { linkPages, linkResults } from "./schema";
import type { ExpectedLink } from "./types";

const serviceSite = (workspaceId: string, siteId: string) => and(eq(linkPages.workspaceId, workspaceId), eq(linkPages.siteId, siteId));

export async function siteForLinks(workspaceId: string, domain: string) {
  const [site] = await db().select({ id: sites.id, domain: sites.domain }).from(sites)
    .where(and(eq(sites.workspaceId, workspaceId), eq(sites.domain, domain)));
  return site;
}

export function pagesForSite(workspaceId: string, siteId: string) {
  return db().select().from(linkPages).where(serviceSite(workspaceId, siteId)).orderBy(asc(linkPages.url));
}

export async function pageFor(workspaceId: string, siteId: string, id: string) {
  const [page] = await db().select().from(linkPages).where(and(serviceSite(workspaceId, siteId), eq(linkPages.id, id)));
  return page;
}

export async function savedPage(workspaceId: string, siteId: string, digest: string) {
  const [page] = await db().select().from(linkPages).where(and(serviceSite(workspaceId, siteId), eq(linkPages.urlDigest, digest)));
  return page;
}

export async function insertPage(page: typeof linkPages.$inferInsert, at: Date) {
  const [row] = await db().insert(linkPages).values(page).returning();
  const { workspaceId, siteId, id } = row!;
  await db().insert(monitors).values({ workspaceId, siteId, kind: "links", linkPageId: id, nextAt: at });
  await db().insert(monitors).values({ workspaceId, siteId, kind: "link-summary", enabled: false, nextAt: at }).onConflictDoNothing();
  return row!;
}

export async function pageMonitor(workspaceId: string, siteId: string, pageId: string) {
  const [row] = await db().select({ id: monitors.id }).from(monitors).where(and(
    eq(monitors.workspaceId, workspaceId), eq(monitors.siteId, siteId), eq(monitors.linkPageId, pageId), eq(monitors.kind, "links"),
  ));
  return row?.id;
}

export async function removePage(workspaceId: string, siteId: string, id: string) {
  const [removed] = await db().delete(linkPages).where(and(serviceSite(workspaceId, siteId), eq(linkPages.id, id))).returning({ id: linkPages.id });
  return Boolean(removed);
}

export async function setPageState(workspaceId: string, id: string, state: Partial<Pick<typeof linkPages.$inferInsert, "failedAt" | "lastCheckedAt" | "pageTitle" | "skip">>) {
  await db().update(linkPages).set(state).where(and(eq(linkPages.workspaceId, workspaceId), eq(linkPages.id, id)));
}

export function pageResults(workspaceId: string, pageId: string) {
  return db().select().from(linkResults).where(and(eq(linkResults.workspaceId, workspaceId), eq(linkResults.pageId, pageId)));
}

export async function replaceResults(workspaceId: string, pageId: string, rows: Array<typeof linkResults.$inferInsert>) {
  const key = and(eq(linkResults.workspaceId, workspaceId), eq(linkResults.pageId, pageId));
  if (rows.length) {
    await db().insert(linkResults).values(rows).onConflictDoUpdate({
      target: [linkResults.pageId, linkResults.urlDigest],
      set: {
        finding: sql`excluded.finding`, baselineDomain: sql`excluded.baseline_domain`, baselineUrl: sql`excluded.baseline_url`,
        accepted: sql`excluded.accepted`, candidate: sql`excluded.candidate`, candidateAt: sql`excluded.candidate_at`,
        confirmed: sql`excluded.confirmed`, confirmedAt: sql`excluded.confirmed_at`,
      },
      setWhere: eq(linkResults.workspaceId, workspaceId),
    });
  }
  await db().delete(linkResults).where(and(key, rows.length ? notInArray(linkResults.urlDigest, rows.map(row => row.urlDigest)) : undefined));
}

export function resultsForSite(workspaceId: string, siteId: string) {
  return db().select({ page: linkPages, result: linkResults }).from(linkResults)
    .innerJoin(linkPages, and(eq(linkPages.id, linkResults.pageId), eq(linkPages.workspaceId, workspaceId)))
    .where(and(serviceSite(workspaceId, siteId), eq(linkResults.workspaceId, workspaceId))).orderBy(asc(linkPages.url), asc(linkResults.id));
}

export async function ignoreResult(workspaceId: string, pageId: string, id: string) {
  await db().delete(linkResults).where(and(eq(linkResults.workspaceId, workspaceId), eq(linkResults.pageId, pageId), eq(linkResults.id, id)));
}

export async function acceptResult(workspaceId: string, pageId: string, entry: typeof linkResults.$inferSelect) {
  await db().update(linkResults).set({
    accepted: entry.confirmed,
    baselineDomain: entry.confirmed?.kind === "new_destination" ? entry.confirmed.destination : entry.baselineDomain,
    baselineUrl: entry.confirmed?.kind === "new_destination" ? entry.confirmed.url ?? null : entry.baselineUrl,
    confirmed: null, confirmedAt: null, candidate: null, candidateAt: null,
  }).where(and(eq(linkResults.workspaceId, workspaceId), eq(linkResults.pageId, pageId), eq(linkResults.id, entry.id)));
}

export async function restoreExpectedResult(workspaceId: string, expected: ExpectedLink, at: Date, isStillMoved: boolean) {
  await db().update(linkResults).set({
    baselineDomain: expected.baselineDomain, baselineUrl: expected.baselineUrl, accepted: null, candidate: null, candidateAt: null,
    confirmed: isStillMoved ? expected.condition : null, confirmedAt: isStillMoved ? at : null,
  }).where(and(eq(linkResults.workspaceId, workspaceId), eq(linkResults.pageId, expected.pageId), eq(linkResults.id, expected.linkId)));
}

export type SavedLinkPage = typeof linkPages.$inferSelect;
export type SavedLinkResult = typeof linkResults.$inferSelect;

export async function fenceLinkPage(workspaceId: string, siteId: string, pageId: string) {
  await db().update(monitors).set({ revision: sql`${monitors.revision} + 1` })
    .where(and(eq(monitors.workspaceId, workspaceId), eq(monitors.siteId, siteId), eq(monitors.linkPageId, pageId)));
}

export async function discardLinkCandidates(workspaceId: string, pageId: string) {
  await db().update(linkResults).set({ candidate: null, candidateAt: null }).where(and(
    eq(linkResults.workspaceId, workspaceId), eq(linkResults.pageId, pageId),
  ));
}

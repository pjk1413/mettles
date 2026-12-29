import { and, desc, eq, isNull } from "drizzle-orm";
import { db } from "../providers";
import { sites } from "../sites/schema";
import { workspaces } from "../workspaces/schema";
import { reports } from "./schema";

const ownSite = and(eq(sites.id, reports.siteId), eq(sites.workspaceId, reports.workspaceId));

export async function ownedReportSite(workspaceId: string, siteId: string) {
  const [row] = await db().select({ id: sites.id }).from(sites)
    .where(and(eq(sites.id, siteId), eq(sites.workspaceId, workspaceId)));
  return row;
}

export function activeReports(workspaceId: string) {
  return db().select({
    id: reports.id, domain: sites.domain, createdAt: reports.createdAt, sealedKey: reports.sealedKey,
  }).from(reports).innerJoin(sites, ownSite).where(and(eq(reports.workspaceId, workspaceId), isNull(reports.turnedOffAt)))
    .orderBy(desc(reports.createdAt), desc(reports.id));
}

export async function storeReport(values: typeof reports.$inferInsert) {
  await db().insert(reports).values(values);
}

export async function stopReport(workspaceId: string, id: string, at: Date) {
  const changed = await db().update(reports).set({ turnedOffAt: at }).where(and(
    eq(reports.workspaceId, workspaceId), eq(reports.id, id), isNull(reports.turnedOffAt),
  )).returning({ id: reports.id });
  return changed.length === 1;
}

export async function activeReportByDigest(digest: string) {
  const [row] = await db().select({
    workspaceId: reports.workspaceId, siteId: reports.siteId, domain: sites.domain, sections: reports.sections,
    name: workspaces.name, timeZone: workspaces.timeZone,
  }).from(reports).innerJoin(sites, ownSite).innerJoin(workspaces, eq(workspaces.id, reports.workspaceId))
    .where(and(eq(reports.keyDigest, digest), isNull(reports.turnedOffAt)));
  return row;
}

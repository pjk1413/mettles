import { and, asc, eq, inArray } from "drizzle-orm";
import { db } from "../providers";
import { sites } from "./schema";

export function workspaceSites(workspaceId: string) {
  return db().select({ id: sites.id, domain: sites.domain }).from(sites)
    .where(eq(sites.workspaceId, workspaceId)).orderBy(asc(sites.domain));
}

export async function insertSites(workspaceId: string, domains: string[]) {
  return db().insert(sites).values(domains.map(domain => ({ workspaceId, domain }))).returning({ id: sites.id });
}

export async function deleteSites(workspaceId: string, ids: string[]) {
  const deleted = await db().delete(sites)
    .where(and(eq(sites.workspaceId, workspaceId), inArray(sites.id, ids)))
    .returning({ id: sites.id });
  return deleted.length;
}

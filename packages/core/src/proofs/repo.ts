import { and, asc, eq, isNull, lte, or } from "drizzle-orm";
import { users } from "../accounts/schema";
import { subscriptions, workingThrough } from "../billing/schema";
import { db, now, transaction } from "../providers";
import { sites } from "../sites/schema";
import { workspaces } from "../workspaces/schema";
import { siteProofs } from "./schema";

const siteJoin = and(eq(sites.id, siteProofs.siteId), eq(sites.workspaceId, siteProofs.workspaceId));
const proofKey = (workspaceId: string, id: string) => and(eq(siteProofs.workspaceId, workspaceId), eq(siteProofs.id, id));
type Proof = typeof siteProofs.$inferSelect;
type ProofState = Partial<Pick<Proof, "status" | "method" | "startedAt" | "provedAt" | "firstMissAt" | "lastCheckedAt" | "nextAt">>;

export async function proofSite(workspaceId: string, domain: string) {
  const [row] = await db().select({ id: sites.id, domain: sites.domain, pausedAt: sites.pausedAt }).from(sites)
    .where(and(eq(sites.workspaceId, workspaceId), eq(sites.domain, domain)));
  return row;
}

export async function readProof(workspaceId: string, siteId: string) {
  const [proof] = await db().select().from(siteProofs)
    .where(and(eq(siteProofs.workspaceId, workspaceId), eq(siteProofs.siteId, siteId)));
  return proof;
}

export async function createProof(workspaceId: string, siteId: string, token: string, at: Date) {
  await db().insert(siteProofs).values({ workspaceId, siteId, token, startedAt: at, nextAt: at }).onConflictDoNothing();
  return readProof(workspaceId, siteId);
}

export function listProofs(workspaceId: string) {
  return db().select({ domain: sites.domain, status: siteProofs.status, method: siteProofs.method, provedAt: siteProofs.provedAt })
    .from(siteProofs).innerJoin(sites, siteJoin).where(eq(siteProofs.workspaceId, workspaceId)).orderBy(asc(sites.domain));
}

export function leaseProofs(at: Date, until: Date, limit: number, requested?: { workspaceId: string; id: string }) {
  return transaction(async () => {
    const rows = await db().select({ proof: siteProofs, domain: sites.domain }).from(siteProofs)
      .innerJoin(sites, siteJoin).innerJoin(subscriptions, eq(subscriptions.workspaceId, siteProofs.workspaceId))
      .where(and(
        requested ? proofKey(requested.workspaceId, requested.id) : lte(siteProofs.nextAt, at),
        or(isNull(siteProofs.leaseUntil), lte(siteProofs.leaseUntil, at)),
        isNull(sites.pausedAt), workingThrough(at),
      )).orderBy(asc(siteProofs.nextAt), asc(siteProofs.id)).limit(limit).for("update", { of: siteProofs, skipLocked: true });
    const claimed = rows.map(({ proof, domain }) => ({ ...proof, domain, revision: proof.revision + 1 }));
    for (const work of claimed) {
      await db().update(siteProofs).set({ leaseUntil: until, revision: work.revision })
        .where(proofKey(work.workspaceId, work.id));
    }
    return claimed;
  });
}

export type ProofWork = Awaited<ReturnType<typeof leaseProofs>>[number];

export async function lockProofWork(work: ProofWork) {
  const [workspace] = await db().select({ id: workspaces.id }).from(workspaces).where(eq(workspaces.id, work.workspaceId)).for("key share");
  if (!workspace) return null;
  const at = now();
  const [proof] = await db().select({ email: users.email }).from(siteProofs)
    .innerJoin(sites, siteJoin)
    .innerJoin(workspaces, eq(workspaces.id, siteProofs.workspaceId))
    .innerJoin(users, eq(users.id, workspaces.ownerId))
    .innerJoin(subscriptions, eq(subscriptions.workspaceId, siteProofs.workspaceId))
    .where(and(proofKey(work.workspaceId, work.id), eq(siteProofs.revision, work.revision), isNull(sites.pausedAt), workingThrough(at)))
    .for("update", { of: siteProofs });
  return proof ? { email: proof.email, at } : null;
}

export async function saveProof(work: ProofWork, patch: ProofState) {
  await db().update(siteProofs).set({ ...patch, leaseUntil: null })
    .where(and(proofKey(work.workspaceId, work.id), eq(siteProofs.revision, work.revision)));
}

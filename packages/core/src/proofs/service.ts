import { randomBytes } from "node:crypto";
import type { ProofResult } from "@mettles/checks/proof";
import { workspacePlan } from "../billing";
import { noticeEmail, queueEmail } from "../outbox";
import { env, now, readSiteProof, transaction } from "../providers";
import { inWorkspaceTransaction } from "../workspaces";
import { createProof, leaseProofs, lockProofWork, proofSite, readProof, saveProof, type ProofWork } from "./repo";

const minute = 60_000;
const day = 24 * 60 * minute;
const windowLength = 3 * day;
const weekly = 7 * day;
const spacing = 10 * minute;
const lease = 6 * minute;
const tickLimit = 4 * minute;

function proofView(proof: NonNullable<Awaited<ReturnType<typeof readProof>>>) {
  return { status: proof.status, token: proof.token, method: proof.method, lastCheckedAt: proof.lastCheckedAt };
}

function notice(work: ProofWork, email: string, kind: "found" | "lost", at: Date) {
  const found = kind === "found";
  const href = new URL(`/app/sites/${encodeURIComponent(work.domain)}/prove`, env().WEB_URL).href;
  return queueEmail(`proof/${work.id}/${kind}/${at.getTime()}`, "proof", noticeEmail(email, href, {
    subject: found ? `Site proved: ${work.domain}` : `Site proof lost: ${work.domain}`,
    text: found ? [`We found your ownership proof for ${work.domain}.`, "You can test forms on this site."]
      : [`We didn’t find ownership proof for ${work.domain} at two weekly checks.`, "Form tests are paused. Put the record or file back to prove the site again."],
    action: found ? "Open your site" : "Prove this site again",
    note: "Leave the proof in place so we can check it again.",
  }), undefined, { workspaceId: work.workspaceId });
}

async function checkWork(work: ProofWork, manual = false) {
  let result: ProofResult = { state: "unknown" };
  const expiredWindow = !manual && work.status === "pending" && now().getTime() > work.startedAt.getTime() + windowLength;
  if (!expiredWindow) {
    try {
      result = await readSiteProof(work.domain, work.token);
    } catch {
      // Keep the current proof on temporary checker failures.
    }
  }
  return transaction(async () => {
    const locked = await lockProofWork(work);
    if (!locked) return "unavailable";
    const { email, at } = locked;
    const stillProved = work.status === "proved";
    const weeklyDue = !work.nextAt || work.nextAt <= at;
    if (result.state === "found") {
      if (!stillProved) await notice(work, email, "found", at);
      await saveProof(work, {
        status: "proved", method: result.method, provedAt: stillProved ? work.provedAt : at,
        firstMissAt: null, lastCheckedAt: at,
        nextAt: stillProved && manual && !weeklyDue ? work.nextAt : new Date(at.getTime() + weekly),
      });
      return "proved";
    }
    if (stillProved) {
      if (manual && !weeklyDue) {
        await saveProof(work, { lastCheckedAt: at });
        return result.state;
      }
      const firstMissAt = result.state === "missing" ? work.firstMissAt ?? at : work.firstMissAt;
      if (result.state === "missing" && firstMissAt && at.getTime() - firstMissAt.getTime() >= weekly) {
        await notice(work, email, "lost", at);
        await saveProof(work, { status: "lost", method: null, lastCheckedAt: at, nextAt: null });
        return "lost";
      }
      await saveProof(work, { firstMissAt, lastCheckedAt: at, nextAt: new Date(at.getTime() + weekly) });
      return result.state;
    }
    const restarting = manual && (work.status !== "pending" || at.getTime() >= work.startedAt.getTime() + windowLength);
    const startedAt = restarting ? at : work.startedAt;
    const deadline = startedAt.getTime() + windowLength;
    const expired = at.getTime() >= deadline;
    const slot = startedAt.getTime() + (Math.floor((at.getTime() - startedAt.getTime()) / spacing) + 1) * spacing;
    await saveProof(work, {
      status: expired ? "expired" : "pending", startedAt, method: null, firstMissAt: null,
      lastCheckedAt: expiredWindow ? work.lastCheckedAt : at,
      nextAt: expired ? null : new Date(Math.min(deadline, slot)),
    });
    return expired ? "expired" : result.state;
  });
}

export function ensureSiteProof(workspaceId: string, domain: string) {
  return inWorkspaceTransaction(workspaceId, async () => {
    const site = await proofSite(workspaceId, domain);
    if (!site) return null;
    const existing = await readProof(workspaceId, site.id);
    const proof = existing ?? await createProof(workspaceId, site.id, randomBytes(20).toString("hex"), now());
    if (!proof) return null;
    return { domain: site.domain, ...proofView(proof) };
  });
}

export async function siteProofView(workspaceId: string, domain: string) {
  const site = await proofSite(workspaceId, domain);
  if (!site) return null;
  const proof = await readProof(workspaceId, site.id);
  return { domain: site.domain, proof: proof ? proofView(proof) : null };
}

export async function checkSiteProof(workspaceId: string, domain: string) {
  const reserved = await inWorkspaceTransaction(workspaceId, async () => {
    const site = await proofSite(workspaceId, domain);
    if (!site) return { state: "missing_site" as const };
    if (site.pausedAt || await workspacePlan(workspaceId) === "check") return { state: "paused" as const };
    const at = now();
    const proof = await readProof(workspaceId, site.id) ?? await createProof(workspaceId, site.id, randomBytes(20).toString("hex"), at);
    if (!proof) return { state: "unavailable" as const };
    if (proof.lastCheckedAt && at.getTime() - proof.lastCheckedAt.getTime() < minute) return { state: "limited" as const };
    const [work] = await leaseProofs(at, new Date(at.getTime() + lease), 1, { workspaceId, id: proof.id });
    return work ? { state: "claimed" as const, work } : { state: "busy" as const };
  });
  return reserved.state === "claimed" ? checkWork(reserved.work, true) : reserved.state;
}

export async function watchProofs() {
  const start = now().getTime();
  let checked = 0;
  for (let at = now(); at.getTime() - start < tickLimit; at = now()) {
    const batch = await leaseProofs(at, new Date(at.getTime() + lease), 8);
    if (!batch.length) break;
    const states = await Promise.all(batch.map(work => checkWork(work)));
    checked += states.filter(state => state !== "unavailable").length;
  }
  return checked;
}

export async function isSiteProved(workspaceId: string, siteId: string) {
  return (await readProof(workspaceId, siteId))?.status === "proved";
}

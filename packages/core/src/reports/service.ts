import { randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { workspacePlan } from "../billing";
import { checkDigest, now, seal, unseal } from "../providers";
import { inWorkspaceTransaction } from "../workspaces";
import { activeReports, ownedReportSite, stopReport, storeReport } from "./repo";
import { reportInput } from "./types";

export async function createReport(workspaceId: string, input: unknown) {
  const parsed = reportInput.safeParse(input);
  if (!parsed.success) return { state: "invalid" as const };
  return inWorkspaceTransaction(workspaceId, async () => {
    if (await workspacePlan(workspaceId) !== "agency") return { state: "plan" as const };
    const { siteId, sections } = parsed.data;
    if (!await ownedReportSite(workspaceId, siteId)) return { state: "missing" as const };
    const id = randomUUID();
    const key = randomBytes(32).toString("base64url");
    await storeReport({
      id, workspaceId, siteId, sections: [...new Set(sections)], createdAt: now(),
      keyDigest: checkDigest("client-report", key), sealedKey: seal(`report:${workspaceId}:${id}`, key),
    });
    return { state: "created" as const, id };
  });
}

export async function reportList(workspaceId: string) {
  const rows = await activeReports(workspaceId);
  return rows.map(({ id, domain, createdAt, sealedKey }) => ({
    id, domain, createdAt, href: `/report/${unseal(`report:${workspaceId}:${id}`, sealedKey)}`,
  }));
}

export async function turnOffReport(workspaceId: string, id: string) {
  if (!z.uuid().safeParse(id).success) return false;
  return inWorkspaceTransaction(workspaceId, () => stopReport(workspaceId, id, now()));
}

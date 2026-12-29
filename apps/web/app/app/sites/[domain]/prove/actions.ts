"use server";

import { checkSiteProof, ensureSiteProof } from "@mettles/core/proofs";
import { notFound, redirect } from "next/navigation";
import { accountRequest } from "../../../../auth-session";
import { billingViewer } from "../../../../billing-viewer";
import { proofFormPath } from "./form-return";

export async function startSiteProof(domain: string, formId?: string) {
  if (!await accountRequest()) notFound();
  const root = `/app/sites/${encodeURIComponent(domain)}/prove`;
  const { workspaceId } = await billingViewer(root);
  if (!await ensureSiteProof(workspaceId, domain)) notFound();
  const target = await proofFormPath(workspaceId, domain, formId);
  redirect(target ? `${root}?form=${encodeURIComponent(formId!)}` : root);
}

export async function checkProofNow(domain: string, formId?: string) {
  if (!await accountRequest()) notFound();
  const root = `/app/sites/${encodeURIComponent(domain)}/prove`;
  const { workspaceId } = await billingViewer(root);
  const target = await proofFormPath(workspaceId, domain, formId);
  const status = await checkSiteProof(workspaceId, domain);
  if (status === "missing_site") notFound();
  if (target && status === "proved") redirect(target);
  redirect(`${root}?message=${status}${target ? `&form=${encodeURIComponent(formId!)}` : ""}`);
}

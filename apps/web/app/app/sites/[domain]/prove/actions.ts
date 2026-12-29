"use server";

import { checkSiteProof, ensureSiteProof } from "@mettles/core/proofs";
import { notFound, redirect } from "next/navigation";
import { accountRequest } from "../../../../auth-session";
import { billingViewer } from "../../../../billing-viewer";

export async function startSiteProof(domain: string) {
  if (!await accountRequest()) notFound();
  const root = `/app/sites/${encodeURIComponent(domain)}/prove`;
  const { workspaceId } = await billingViewer(root);
  if (!await ensureSiteProof(workspaceId, domain)) notFound();
  redirect(root);
}

export async function checkProofNow(domain: string) {
  if (!await accountRequest()) notFound();
  const root = `/app/sites/${encodeURIComponent(domain)}/prove`;
  const { workspaceId } = await billingViewer(root);
  const status = await checkSiteProof(workspaceId, domain);
  if (status === "missing_site") notFound();
  redirect(`${root}?message=${status}`);
}

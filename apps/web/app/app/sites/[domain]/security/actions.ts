"use server";

import { checkSiteSecurity } from "@mettles/core/watching";
import { notFound, redirect } from "next/navigation";
import { accountRequest } from "../../../../auth-session";
import { billingViewer } from "../../../../billing-viewer";

export async function checkHeaders(domain: string) {
  if (!await accountRequest()) notFound();
  const path = `/app/sites/${encodeURIComponent(domain)}/security`;
  const { workspaceId } = await billingViewer(path);
  const result = await checkSiteSecurity(workspaceId, domain);
  if (result === "missing") notFound();
  redirect(`${path}?message=${result}`);
}

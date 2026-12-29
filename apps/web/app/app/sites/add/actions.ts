"use server";

import { addSites, previewSites, siteBatchInput } from "@mettles/core/sites";
import { notFound, redirect } from "next/navigation";
import { accountRequest } from "../../../auth-session";
import { billingViewer } from "../../../billing-viewer";

export type SiteBatchState = {
  raw: string;
  preview?: Awaited<ReturnType<typeof previewSites>>;
  error?: string;
};

export async function submitSites(previous: SiteBatchState, form: FormData): Promise<SiteBatchState> {
  if (!await accountRequest()) notFound();
  const { workspaceId } = await billingViewer("/app/sites/add");
  const input = siteBatchInput.safeParse(form.get("domains"));
  if (!input.success) return { raw: previous.raw, error: "Paste up to 50 domains, one per line." };
  const raw = input.data;
  if (form.get("intent") === "add" && previous.raw === raw) {
    const result = await addSites(workspaceId, raw);
    if (result.added) redirect("/app/sites");
    return { raw, preview: result.preview };
  }
  return { raw, preview: await previewSites(workspaceId, raw) };
}

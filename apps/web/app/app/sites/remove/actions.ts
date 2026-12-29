"use server";

import { removeSites, removeSitesInput, SiteNotFound } from "@mettles/core/sites";
import { notFound, redirect } from "next/navigation";
import { accountRequest } from "../../../auth-session";
import { billingViewer } from "../../../billing-viewer";

export async function submitRemove(_message: string, form: FormData) {
  if (!await accountRequest()) notFound();
  const { workspaceId } = await billingViewer("/app/sites/remove");
  const input = removeSitesInput.safeParse(form.getAll("site"));
  if (!input.success) return "Choose at least one site to remove.";
  try {
    await removeSites(workspaceId, input.data);
  } catch (error) {
    if (error instanceof SiteNotFound) notFound();
    throw error;
  }
  redirect("/app/sites");
}

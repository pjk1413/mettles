"use server";

import { createReport, turnOffReport } from "@mettles/core/reports";
import { notFound, redirect } from "next/navigation";
import { accountRequest } from "../../auth-session";
import { billingViewer } from "../../billing-viewer";

const path = "/app/reports";

async function owner() {
  if (!await accountRequest()) notFound();
  return (await billingViewer(path)).workspaceId;
}

export async function makeReport(data: FormData) {
  const workspaceId = await owner();
  const result = await createReport(workspaceId, { siteId: data.get("site"), sections: data.getAll("section") });
  if (result.state === "missing") notFound();
  redirect(`${path}?message=${result.state}`);
}

export async function revokeReport(id: string) {
  if (!await turnOffReport(await owner(), id)) notFound();
  redirect(path + "?message=off");
}

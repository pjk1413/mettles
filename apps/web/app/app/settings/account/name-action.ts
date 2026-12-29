"use server";

import { changeWorkspaceName } from "@mettles/core/workspaces";
import { notFound, redirect } from "next/navigation";
import { accountRequest } from "../../../auth-session";
import { billingViewer } from "../../../billing-viewer";

export async function saveReportName(data: FormData) {
  if (!await accountRequest()) notFound();
  const path = "/app/settings/account";
  const { workspaceId } = await billingViewer(path);
  const saved = await changeWorkspaceName(workspaceId, data.get("name"));
  redirect(`${path}?name=${saved ? "saved" : "invalid"}`);
}

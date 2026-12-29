"use server";

import { changeAccountPassword, deleteWorkspaceAccount, emailAddress, requestEmailChange } from "@mettles/core/accounts";
import { FreeCheckLimit, visitorAddress } from "@mettles/core/limits";
import { changeWorkspaceName } from "@mettles/core/workspaces";
import { notFound, redirect } from "next/navigation";
import { accountRequest, clearSession, writeSession } from "../../../auth-session";
import { billingViewer } from "../../../billing-viewer";

const path = "/app/settings/account";

async function owner() {
  const request = await accountRequest();
  if (!request) notFound();
  return { ...await billingViewer(path), visitor: visitorAddress(request.get("x-forwarded-for")) };
}

export async function saveAccountDetails(data: FormData) {
  const { workspaceId, workspace, visitor } = await owner();
  const email = emailAddress.safeParse(data.get("email"));
  if (!email.success || !await changeWorkspaceName(workspaceId, data.get("name"), data.get("timeZone"))) {
    redirect(path + "?message=details-invalid");
  }
  const emailState = await requestEmailChange(workspace.ownerId, email.data, visitor);
  const message = emailState === "sent" ? "email-sent" : emailState === "limited" ? "email-limited" : "saved";
  redirect(`${path}?message=${message}`);
}

export async function saveAccountPassword(_state: { error?: string }, data: FormData): Promise<{ error?: string }> {
  const { workspace, visitor } = await owner();
  try {
    const result = await changeAccountPassword(workspace.ownerId, {
      current: data.get("current"), password: data.get("password"), again: data.get("again"),
    }, visitor);
    if (result.state === "missing") notFound();
    if (result.state === "invalid") return { error: result.message };
    if (result.state === "failed") {
      await clearSession();
      redirect("/signin?account=password-retry");
    }
    await writeSession(result.session);
    redirect(path + "?message=password-saved");
  } catch (error) {
    if (error instanceof FreeCheckLimit) return { error: "Too many tries. Wait a few minutes and try again." };
    throw error;
  }
}

export async function deleteAccount(data: FormData) {
  const { workspaceId, workspace } = await owner();
  const result = await deleteWorkspaceAccount(workspaceId, workspace.ownerId, data.get("email"));
  if (result === "missing") notFound();
  if (result !== "deleted") redirect(`${path}?message=delete-${result}`);
  await clearSession();
  redirect("/signin?account=deleted");
}

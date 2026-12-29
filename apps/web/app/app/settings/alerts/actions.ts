"use server";

import { addAlertRecipient, alertPreferencesInput, sendTestAlerts, updateAlertSettings } from "@mettles/core/alerts";
import { notFound, redirect } from "next/navigation";
import { accountRequest } from "../../../auth-session";
import { billingViewer } from "../../../billing-viewer";

const path = "/app/settings/alerts";

async function settingsOwner() {
  if (!await accountRequest()) notFound();
  return billingViewer(path);
}

export async function addAddress(form: FormData) {
  const { workspaceId } = await settingsOwner();
  const address = form.get("email");
  const result = await addAlertRecipient(workspaceId, typeof address === "string" ? address : "");
  redirect(`${path}?notice=${result}`);
}

export async function testAlerts() {
  const { workspaceId } = await settingsOwner();
  const sent = await sendTestAlerts(workspaceId);
  redirect(`${path}?notice=${sent ? "test" : "no-recipients"}`);
}

export async function saveAlertSettings(form: FormData) {
  const { workspaceId } = await settingsOwner();
  const preferences = alertPreferencesInput.safeParse({ enabled: form.getAll("kind"), from: form.get("from"), until: form.get("until") });
  if (!preferences.success) redirect(`${path}?notice=hours`);
  await updateAlertSettings(workspaceId, preferences.data);
  redirect(`${path}?notice=preferences`);
}

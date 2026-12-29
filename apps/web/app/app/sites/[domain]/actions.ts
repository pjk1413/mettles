"use server";

import { removeSites, SiteNotFound } from "@mettles/core/sites";
import { changeSiteSettings, manualIssueCheck, markSiteIssueExpected, pauseSite, siteIdForDomain, undoLinkChange } from "@mettles/core/watching";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { accountRequest } from "../../../auth-session";
import { billingViewer } from "../../../billing-viewer";

const issueInput = z.uuid();
const settingsInput = z.object({
  monitor: z.array(z.enum(["records", "certificate", "web", "links", "security"])).max(5),
  selector: z.string().max(253),
});

async function session(domain: string) {
  if (!await accountRequest()) notFound();
  const path = `/app/sites/${encodeURIComponent(domain)}`;
  return { ...await billingViewer(path), path };
}

function issueId(form: FormData) {
  const input = issueInput.safeParse(form.get("issue"));
  if (!input.success) notFound();
  return input.data;
}

export async function checkIssue(domain: string, form: FormData) {
  const { workspaceId, path } = await session(domain);
  const result = await manualIssueCheck(workspaceId, domain, issueId(form));
  if (result === "missing") notFound();
  redirect(`${path}?message=${result}`);
}

export async function setExpected(domain: string, undo: boolean, form: FormData) {
  const { workspaceId, path } = await session(domain);
  const change = undo ? issueInput.safeParse(form.get("linkChange")) : null;
  const result = change?.success ? await undoLinkChange(workspaceId, domain, change.data)
    : await markSiteIssueExpected(workspaceId, domain, issueId(form), undo);
  if (result === "missing") notFound();
  redirect(`${path}?message=${result === "saved" ? (undo ? "undone" : "expected") : "unavailable"}`);
}

export async function saveSettings(domain: string, form: FormData) {
  const { workspaceId, path } = await session(domain);
  const values = settingsInput.safeParse({ monitor: form.getAll("monitor"), selector: form.get("selector") });
  if (!values.success) redirect(`${path}?message=selector#site-settings`);
  const { monitor, selector } = values.data;
  const result = await changeSiteSettings(workspaceId, domain, monitor, selector);
  if (result === "missing") notFound();
  redirect(`${path}?message=${result === "saved" ? "settings" : "selector"}#site-settings`);
}

export async function togglePause(domain: string, paused: boolean) {
  const { workspaceId, path } = await session(domain);
  if (!await pauseSite(workspaceId, domain, paused)) notFound();
  redirect(`${path}?message=${paused ? "paused" : "resumed"}#site-settings`);
}

export async function removeThisSite(domain: string) {
  const { workspaceId } = await session(domain);
  const id = await siteIdForDomain(workspaceId, domain);
  if (!id) notFound();
  try {
    await removeSites(workspaceId, [id]);
  } catch (error) {
    if (error instanceof SiteNotFound) notFound();
    throw error;
  }
  redirect("/app/sites");
}

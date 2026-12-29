"use server";

import { addLinkPage } from "@mettles/core/link-pages";
import { checkWatchedLinkPage, decideLink, stopWatchingLinkPage } from "@mettles/core/watching";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { accountRequest } from "../../../../auth-session";
import { billingViewer } from "../../../../billing-viewer";

const uuid = z.uuid();

async function session(domain: string) {
  if (!await accountRequest()) notFound();
  const sitePath = `/app/sites/${encodeURIComponent(domain)}`;
  return { ...await billingViewer(sitePath), sitePath, linksPath: sitePath + "/links" };
}

export async function addPage(domain: string, form: FormData) {
  const { workspaceId, linksPath } = await session(domain);
  const page = form.get("page");
  const skip = form.get("skip");
  const result = await addLinkPage(workspaceId, domain, typeof page === "string" ? page : "", typeof skip === "string" ? skip : "");
  if (result.state === "missing") notFound();
  if (result.state !== "added" && result.state !== "existing") redirect(`${linksPath}/add?message=${result.state}`);
  if (result.state === "added") await checkWatchedLinkPage(workspaceId, domain, result.page.id);
  redirect(`${linksPath}/add?page=${result.page.id}`);
}

export async function checkPage(domain: string, pageId: string, inFix = false) {
  const { workspaceId, sitePath, linksPath } = await session(domain);
  if (!uuid.safeParse(pageId).success) notFound();
  const result = await checkWatchedLinkPage(workspaceId, domain, pageId, true);
  if (result === "missing") notFound();
  redirect(inFix ? `${sitePath}?message=${result}` : `${linksPath}?page=${pageId}&message=${result}`);
}

export async function stopPage(domain: string, pageId: string) {
  const { workspaceId, linksPath } = await session(domain);
  if (!uuid.safeParse(pageId).success || !await stopWatchingLinkPage(workspaceId, domain, pageId)) notFound();
  redirect(`${linksPath}?message=stopped`);
}

export async function actOnLink(domain: string, pageId: string, linkId: string, decision: "ignore" | "expected") {
  const { workspaceId, sitePath } = await session(domain);
  if (!uuid.safeParse(pageId).success || !uuid.safeParse(linkId).success) notFound();
  const result = await decideLink(workspaceId, domain, pageId, linkId, decision);
  if (result === "missing") notFound();
  redirect(`${sitePath}?message=${result === "saved" ? decision === "ignore" ? "link-ignored" : "link-expected" : "unavailable"}`);
}

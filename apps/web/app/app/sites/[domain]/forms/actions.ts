"use server";

import type { FormChoice } from "@mettles/checks/forms";
import { addForm, checkFormNow, editForm, formDetail, inspectSiteForm, pauseForm, stopForm } from "@mettles/core/forms";
import { ensureSiteProof } from "@mettles/core/proofs";
import { notFound, redirect } from "next/navigation";
import { accountRequest } from "../../../../auth-session";
import { billingViewer } from "../../../../billing-viewer";

export type FormActionState = { url?: string; forms?: FormChoice[]; error?: string };

const root = (domain: string) => `/app/sites/${encodeURIComponent(domain)}`;
const formPath = (domain: string, id: string) => `${root(domain)}/forms/${encodeURIComponent(id)}`;

async function owner(path: string) {
  if (!await accountRequest()) notFound();
  return billingViewer(path);
}

export async function addSiteForm(domain: string, prior: FormActionState, form: FormData): Promise<FormActionState> {
  const { workspaceId } = await owner(`${root(domain)}/forms/add`);
  const url = form.get("url");
  if (form.get("intent") !== "save") {
    const result = await inspectSiteForm(workspaceId, domain, url);
    if (result.state === "missing") notFound();
    return result.state === "read" ? { url: String(url), forms: result.forms }
      : { url: String(url ?? ""), error: result.reason };
  }
  const result = await addForm(workspaceId, domain, {
    url, index: form.get("index"), name: "Contact form", time: form.get("time") ?? "09:00",
  });
  if (result.state === "missing") notFound();
  if (result.state === "saved") redirect(formPath(domain, result.formId));
  return { ...prior, error: result.state === "limit" ? `Your plan allows ${result.limit} saved forms.` : result.reason };
}

export async function updateSiteForm(domain: string, id: string, _state: FormActionState, data: FormData): Promise<FormActionState> {
  const path = formPath(domain, id);
  const { workspaceId } = await owner(`${path}/edit`);
  const result = await editForm(workspaceId, domain, id, {
    url: data.get("url"), index: data.get("index"), name: data.get("name"), time: data.get("time"),
  });
  if (result.state === "missing") notFound();
  if (result.state === "saved") redirect(path + "?message=saved");
  return { error: result.reason };
}

export async function testSiteForm(domain: string, id: string, data: FormData) {
  const path = formPath(domain, id);
  const { workspaceId } = await owner(path);
  const result = await checkFormNow(workspaceId, domain, id, data.get("firstTime") ?? undefined);
  if (result === "missing") notFound();
  redirect(`${path}?message=${result}`);
}

export async function pauseSiteForm(domain: string, id: string, paused: boolean) {
  const path = formPath(domain, id);
  const { workspaceId } = await owner(`${path}/edit`);
  if (!await pauseForm(workspaceId, domain, id, paused)) notFound();
  redirect(`${path}?message=${paused ? "pause-saved" : "resume-saved"}`);
}

export async function removeSiteForm(domain: string, id: string) {
  const { workspaceId } = await owner(`${formPath(domain, id)}/edit`);
  if (!await stopForm(workspaceId, domain, id)) notFound();
  redirect(root(domain) + "?message=form-removed");
}

export async function startFormProof(domain: string, id: string) {
  const { workspaceId } = await owner(formPath(domain, id));
  if (!await formDetail(workspaceId, domain, id) || !await ensureSiteProof(workspaceId, domain)) notFound();
  redirect(`${root(domain)}/prove?form=${encodeURIComponent(id)}`);
}

"use server";

import { changeJobAddress, createJob, editJob, pauseJobAlerts, removeJob } from "@mettles/core/jobs";
import { env } from "@mettles/core/providers";
import { notFound, redirect } from "next/navigation";
import { accountRequest } from "../../auth-session";
import { billingViewer } from "../../billing-viewer";

export type JobFormState = { error?: string; command?: string; jobId?: string };

const root = "/app/jobs";
const jobPath = (id: string) => `${root}/${encodeURIComponent(id)}`;

function formValues(form: FormData) {
  const frequency = form.get("frequency");
  const hourlyMinute = form.get("hourlyMinute");
  const time = frequency === "hourly" && typeof hourlyMinute === "string" ? `00:${hourlyMinute.padStart(2, "0")}` : form.get("time");
  return { name: form.get("name"), siteId: form.get("siteId"), frequency, time,
    weekday: form.get("weekday") ?? 1, monthDay: form.get("monthDay") ?? 1, grace: form.get("grace") };
}

function curlCommand(key: string) {
  return `curl -fsS ${new URL(`/ping/${key}`, env().WEB_URL).href}`;
}

async function actionViewer(path: string) {
  if (!await accountRequest()) notFound();
  return billingViewer(path);
}

export async function saveNewJob(_state: JobFormState, form: FormData): Promise<JobFormState> {
  const { workspaceId } = await actionViewer(`${root}/add`);
  const result = await createJob(workspaceId, formValues(form));
  if (result.state === "created") return { command: curlCommand(result.key), jobId: result.jobId };
  if (result.state === "limit") return { error: result.limit ? `Your plan allows ${result.limit} jobs. Delete a job or change your plan to add another.` : "Choose a Watch plan to connect a job." };
  return { error: result.state === "site" ? "Choose a site in this workspace." : "Enter a name and a valid schedule." };
}

export async function saveJob(id: string, _state: JobFormState, form: FormData): Promise<JobFormState> {
  const path = jobPath(id);
  const { workspaceId } = await actionViewer(`${path}/edit`);
  const result = await editJob(workspaceId, id, formValues(form));
  if (result === "missing") notFound();
  if (result !== "saved") return { error: result === "site" ? "Choose a site in this workspace." : "Enter a name and a valid schedule." };
  redirect(`${path}?message=saved`);
}

export async function rotateJob(id: string): Promise<JobFormState> {
  const { workspaceId } = await actionViewer(jobPath(id));
  const key = await changeJobAddress(workspaceId, id);
  if (!key) notFound();
  return { command: curlCommand(key) };
}

export async function toggleJobAlerts(id: string, paused: boolean) {
  const path = jobPath(id);
  const { workspaceId } = await actionViewer(path);
  if (!await pauseJobAlerts(workspaceId, id, paused)) notFound();
  redirect(`${path}?message=${paused ? "paused" : "resumed"}`);
}

export async function deleteSavedJob(id: string) {
  const { workspaceId } = await actionViewer(`${jobPath(id)}/edit`);
  if (!await removeJob(workspaceId, id)) notFound();
  redirect(`${root}?message=deleted`);
}

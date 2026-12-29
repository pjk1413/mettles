import { randomBytes } from "node:crypto";
import { z } from "zod";
import { addWithinLimit, PlanLimitError, workspaceUsage } from "../billing";
import { cancelPendingFormAlerts } from "../outbox";
import { env, now, readFormPage } from "../providers";
import { inWorkspaceTransaction } from "../workspaces";
import { createForm, deleteForm, formHistory, formSite, ownedForm, readFormTest, updateForm, updateTest } from "./repo";
import { nextFormRun } from "./service-schedule";
import { formAddressInput, formSettingsInput } from "./types";

const idInput = z.uuid();

export async function inspectSiteForm(workspaceId: string, domain: string, url: unknown) {
  if (!await formSite(workspaceId, domain)) return { state: "missing" as const };
  const parsed = formAddressInput.safeParse(url);
  if (!parsed.success || new URL(parsed.data).hostname !== domain) {
    return { state: "invalid" as const, reason: "Enter a page address on this site." };
  }
  try {
    return await readFormPage({ domain, url: parsed.data });
  } catch {
    return { state: "unavailable" as const, reason: "We couldn’t load the form page." };
  }
}

async function supportedForm(workspaceId: string, domain: string, url: string, index: number) {
  const preview = await inspectSiteForm(workspaceId, domain, url);
  if (preview.state === "missing") return { state: "missing" as const };
  if (preview.state !== "read") return { state: "invalid" as const, reason: preview.reason };
  const choice = preview.forms.find(form => form.index === index);
  if (!choice?.fingerprint) return { state: "invalid" as const, reason: choice?.reason ?? "Choose a form we can read." };
  return { state: "read" as const, fingerprint: choice.fingerprint };
}

export async function addForm(workspaceId: string, domain: string, input: unknown) {
  const parsed = formSettingsInput.safeParse(input);
  if (!parsed.success) return { state: "invalid" as const, reason: "Enter a name, page address and time." };
  const settings = parsed.data;
  const inspected = await supportedForm(workspaceId, domain, settings.url, settings.index);
  if (inspected.state !== "read") return inspected;
  try {
    return await addWithinLimit(workspaceId, "forms", async id => (await workspaceUsage(id)).forms, async id => {
      const site = await formSite(id, domain);
      if (!site) return { state: "missing" as const };
      const key = randomBytes(10).toString("hex");
      const formId = await createForm({
        workspaceId: id, siteId: site.siteId, name: settings.name, url: settings.url, index: settings.index,
        fingerprint: inspected.fingerprint, address: `test-${key}@${env().INBOUND_DOMAIN}`,
        schedule: settings.time, scheduleZone: "UTC", createdAt: now(),
      });
      return { state: "saved" as const, formId };
    });
  } catch (error) {
    if (error instanceof PlanLimitError) return { state: "limit" as const, limit: error.limit };
    throw error;
  }
}

export async function editForm(workspaceId: string, domain: string, id: string, input: unknown) {
  if (!idInput.safeParse(id).success) return { state: "missing" as const };
  const parsed = formSettingsInput.safeParse(input);
  if (!parsed.success) return { state: "invalid" as const, reason: "Enter a name, page address and time." };
  const settings = parsed.data;
  const current = await ownedForm(workspaceId, id);
  if (!current || current.domain !== domain) return { state: "missing" as const };
  const sourceChanged = current.form.url !== settings.url || current.form.index !== settings.index;
  const inspected = await supportedForm(workspaceId, domain, settings.url, settings.index);
  if (sourceChanged && inspected.state !== "read") return inspected;
  return inWorkspaceTransaction(workspaceId, async ({ timeZone }) => {
    const saved = await ownedForm(workspaceId, id, true);
    if (!saved || saved.domain !== domain) return { state: "missing" as const };
    const { form } = saved;
    if (form.url !== current.form.url || form.index !== current.form.index || form.fingerprint !== current.form.fingerprint) {
      return { state: "invalid" as const, reason: "This form changed while it was open. Read it again." };
    }
    const fingerprint = inspected.state === "read" ? inspected.fingerprint : form.fingerprint;
    const changed = sourceChanged || form.fingerprint !== fingerprint;
    if (changed && form.activeTestId) {
      const test = await readFormTest(workspaceId, form.activeTestId);
      if (test) await updateTest(test, { status: "unavailable", reason: "The form settings changed." });
    }
    const schedule = settings.time;
    const reschedule = changed || schedule !== form.schedule;
    await updateForm(form, {
      name: settings.name, schedule, url: settings.url, index: settings.index, fingerprint,
      scheduleZone: reschedule ? timeZone : form.scheduleZone,
      ...(changed ? { activeTestId: null, nextAttempt: 1 } : {}),
      ...(reschedule && form.enabledAt && (changed || !form.activeTestId)
        ? { nextAt: nextFormRun({ schedule }, timeZone, now()) } : {}),
    });
    return { state: "saved" as const };
  });
}

export function pauseForm(workspaceId: string, domain: string, id: string, paused: boolean) {
  if (!idInput.safeParse(id).success) return false;
  return inWorkspaceTransaction(workspaceId, async ({ timeZone }) => {
    const saved = await ownedForm(workspaceId, id, true);
    if (!saved || saved.domain !== domain) return false;
    const { form } = saved;
    if (paused) await cancelPendingFormAlerts(id);
    await updateForm(form, {
      pausedAt: paused ? now() : null,
      ...(!paused && form.enabledAt && !form.activeTestId
        ? { nextAt: nextFormRun(form, timeZone, now()), nextAttempt: 1, scheduleZone: timeZone } : {}),
    });
    return true;
  });
}

export function stopForm(workspaceId: string, domain: string, id: string) {
  if (!idInput.safeParse(id).success) return false;
  return inWorkspaceTransaction(workspaceId, async () => {
    const saved = await ownedForm(workspaceId, id, true);
    if (!saved || saved.domain !== domain) return false;
    await cancelPendingFormAlerts(id);
    return deleteForm(workspaceId, id);
  });
}

export async function formDetail(workspaceId: string, domain: string, id: string) {
  if (!idInput.safeParse(id).success) return null;
  const saved = await ownedForm(workspaceId, id);
  if (!saved || saved.domain !== domain) return null;
  const tests = await formHistory(workspaceId, id);
  return { ...saved, tests: tests.map(({ id: testId, attempt, status, sentAt, arrivedAt, reason }) => ({
    id: testId, attempt, status, sentAt, arrivedAt, reason,
  })) };
}

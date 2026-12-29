import { randomBytes } from "node:crypto";
import { workspacePlan } from "../billing";
import { checkDigest, now, sendFormTest } from "../providers";
import { inWorkspaceTransaction } from "../workspaces";
import {
  createFormTest, dueDeadlines, dueForms, formHistory, ownedForm, readFormTest, updateForm, updateTest, type FormTest,
} from "./repo";
import { formNotice } from "./service-email";
import { minute, nextFormRun, secondTryAfter, waitForLead } from "./service-schedule";
import { dailyFormTime } from "./types";

type Reservation = { workspaceId: string; formId: string; id: string; key: string };
type Mode = "manual" | "scheduled";
type Owned = NonNullable<Awaited<ReturnType<typeof ownedForm>>>;

async function authorized(workspaceId: string, saved: Owned) {
  return saved.proof === "proved" && !saved.sitePausedAt && !saved.form.pausedAt && await workspacePlan(workspaceId) !== "check";
}

async function missAttempt(saved: Owned, test: FormTest, timeZone: string, at: Date, reason?: string) {
  const { form, domain } = saved;
  await updateTest(test, { status: "missed", reason });
  if (test.attempt === 1) {
    await updateForm(form, { activeTestId: null, nextAt: new Date(test.sentAt.getTime() + secondTryAfter), nextAttempt: 2 });
    return;
  }
  const regular = { activeTestId: null, nextAt: nextFormRun(form, timeZone, at), nextAttempt: 1, scheduleZone: timeZone } as const;
  const [, first] = await formHistory(form.workspaceId, form.id, 2);
  if (first?.attempt === 1 && first.status === "arrived") {
    await updateForm(form, regular);
    return;
  }
  if (!form.issueAt) {
    await formNotice(form, domain, at, false, Boolean(reason || first?.reason));
  }
  await updateForm(form, {
    ...regular, issueAt: form.issueAt ?? at,
  });
}

async function reserve(workspaceId: string, formId: string, mode: Mode, domain?: string, proposedTime?: unknown) {
  return inWorkspaceTransaction(workspaceId, async ({ timeZone }) => {
    const saved = await ownedForm(workspaceId, formId, true);
    if (!saved || (domain && saved.domain !== domain)) return { state: "missing" as const };
    if (!await authorized(workspaceId, saved)) return { state: "paused" as const };
    const { form } = saved;
    const at = now();
    if (form.activeTestId) return { state: "busy" as const };
    if (mode === "manual" && form.lastManualAt && at.getTime() - form.lastManualAt.getTime() < minute) return { state: "limited" as const };
    const schedule = !form.enabledAt && proposedTime !== undefined ? dailyFormTime.safeParse(proposedTime) : null;
    if (schedule && !schedule.success) return { state: "invalid" as const };
    if (mode === "scheduled") {
      if (!form.enabledAt) return { state: "skipped" as const };
      if (form.nextAttempt === 1 && form.scheduleZone !== timeZone) {
        await updateForm(form, { scheduleZone: timeZone, nextAt: nextFormRun(form, timeZone, at), nextAttempt: 1 });
        return { state: "skipped" as const };
      }
      if (!form.nextAt || form.nextAt > at) return { state: "skipped" as const };
    }
    const key = randomBytes(16).toString("hex");
    const test = await createFormTest({
      workspaceId, formId, digest: checkDigest("form-attempt", key), attempt: mode === "manual" ? 1 : form.nextAttempt,
      sentAt: at, deadline: new Date(at.getTime() + waitForLead),
    });
    await updateForm(form, {
      enabledAt: form.enabledAt ?? at, activeTestId: test.id, nextAt: null, scheduleZone: timeZone,
      ...(schedule ? { schedule: schedule.data } : {}),
      ...(mode === "manual" ? { lastManualAt: at } : {}),
    });
    return { state: "reserved" as const, work: { workspaceId, formId, id: test.id, key } };
  });
}

async function dispatch(work: Reservation) {
  // The send reservation is already committed. This lock keeps proof loss and
  // configuration changes from racing a new submission.
  return inWorkspaceTransaction(work.workspaceId, async ({ timeZone }) => {
    const saved = await ownedForm(work.workspaceId, work.formId, true);
    if (!saved || saved.form.activeTestId !== work.id) return "missing";
    const { form, domain } = saved;
    const test = await readFormTest(work.workspaceId, work.id);
    if (!test || test.status !== "sending") return "skipped";
    const at = now();
    if (!await authorized(work.workspaceId, saved) || test.deadline <= at) {
      await updateTest(test, { status: "unavailable", reason: "The test was paused before submission." });
      await updateForm(form, { activeTestId: null, nextAt: nextFormRun(form, timeZone, at), nextAttempt: 1 });
      return "paused";
    }

    try {
      const result = await sendFormTest({ domain, url: form.url, index: form.index, fingerprint: form.fingerprint, address: form.address, key: work.key });
      if (result.state === "accepted") {
        await updateTest(test, { status: "waiting" });
        return "waiting";
      }
      if (result.state === "rejected") {
        await missAttempt(saved, test, timeZone, now(), result.reason);
        return "missed";
      }
      await updateTest(test, { status: "unavailable", reason: result.reason });
      await updateForm(form, { activeTestId: null, nextAt: nextFormRun(form, timeZone, now()), nextAttempt: 1 });
      return "unavailable";
    } catch {
      // A lost acknowledgement cannot justify sending another copy.
      return "uncertain";
    }
  });
}

export async function checkFormNow(workspaceId: string, domain: string, id: string, proposedTime?: unknown) {
  const work = await reserve(workspaceId, id, "manual", domain, proposedTime);
  return work.state === "reserved" ? dispatch(work.work) : work.state;
}

async function settleDeadlines() {
  for (const due of await dueDeadlines(now())) {
    await inWorkspaceTransaction(due.workspaceId, async ({ timeZone }) => {
      const saved = await ownedForm(due.workspaceId, due.formId, true);
      const test = await readFormTest(due.workspaceId, due.id);
      const at = now();
      if (!saved || !test || saved.form.activeTestId !== test.id || test.deadline > at ||
        (test.status !== "waiting" && test.status !== "sending")) return;
      const { form } = saved;
      const regular = { activeTestId: null, nextAt: nextFormRun(form, timeZone, at), nextAttempt: 1, scheduleZone: timeZone };
      if (test.status === "sending" || !await authorized(due.workspaceId, saved)) {
        await updateTest(test, { status: "unavailable", reason: test.status === "sending" ? "We couldn’t confirm the submission." : "Daily tests are paused." });
        await updateForm(form, regular);
        return;
      }
      await missAttempt(saved, test, timeZone, at);
    });
  }
}

export async function watchForms() {
  await settleDeadlines();
  const rows = await dueForms(now());
  const limit = now().getTime() + 4 * minute;
  let attempts = 0;
  for (let offset = 0; offset < rows.length && now().getTime() < limit; offset += 4) {
    const batch = await Promise.all(rows.slice(offset, offset + 4).map(async ({ workspaceId, formId }) => {
      const work = await reserve(workspaceId, formId, "scheduled");
      if (work.state !== "reserved") return false;
      await dispatch(work.work);
      return true;
    }));
    attempts += batch.filter(Boolean).length;
  }
  return attempts;
}

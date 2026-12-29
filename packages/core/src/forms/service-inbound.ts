import { checkDigest, inboundContent, inboundEnvelope, now } from "../providers";
import { inWorkspaceTransaction } from "../workspaces";
import { formHistory, knownAddress, ownedForm, purgeReceipts, readFormTest, recordInbound, testWithDigest, updateForm, updateTest } from "./repo";
import { formNotice } from "./service-email";
import { minute, nextFormRun } from "./service-schedule";

function keysFrom(parts: string[]) {
  return [...new Set(parts.flatMap(part => {
    const text = part.replace(/<[^>]+>/gu, " ");
    return [...text.matchAll(/Mettles test key:\s*([a-f0-9]{32})(?![a-f0-9])/giu)]
      .map(match => match[1]!.toLowerCase());
  }))].slice(0, 30);
}

export async function receiveFormMail(raw: Buffer, headers: Headers) {
  const { id, event, receivedAt } = inboundEnvelope(raw, headers);
  const eventKey = checkDigest("form-inbound", id);
  const to = event.data.to.map(address => address.trim().toLowerCase());
  if (!await knownAddress(to)) {
    await recordInbound(eventKey, receivedAt);
    return;
  }
  const keys = keysFrom(await inboundContent(event));
  for (const key of keys) {
    const match = await testWithDigest(checkDigest("form-attempt", key));
    if (!match || !to.includes(match.address)) continue;
    const { workspaceId, formId, id: testId } = match.test;
    const matched = await inWorkspaceTransaction(workspaceId, async ({ timeZone }) => {
      const saved = await ownedForm(workspaceId, formId, true);
      const test = await readFormTest(workspaceId, testId);
      const at = now();
      if (!saved || !test || receivedAt < test.sentAt || receivedAt > test.deadline || receivedAt.getTime() > at.getTime() + minute) return false;
      const active = saved.form.activeTestId === testId && (test.status === "waiting" || test.status === "sending");
      const missed = test.status === "missed" && !test.reason;
      if (!active && !missed) return false;
      if (!await recordInbound(eventKey, receivedAt, testId)) return true;
      const { form, domain } = saved;
      await updateTest(test, { status: "arrived", arrivedAt: receivedAt });
      if (missed) {
        const [latest, previous] = await formHistory(workspaceId, formId, 2);
        const recent = latest?.id === testId || latest?.attempt === 2 && previous?.id === testId;
        if (!recent) return true;
      }
      if (form.issueAt && !form.pausedAt && !saved.sitePausedAt) await formNotice(form, domain, form.issueAt, true);
      const arrived = { lastArrivedAt: form.lastArrivedAt && form.lastArrivedAt > receivedAt ? form.lastArrivedAt : receivedAt, issueAt: null };
      // A correctly matched earlier lead never changes the state of a newer active attempt.
      await updateForm(form, form.activeTestId && form.activeTestId !== testId ? arrived : {
        ...arrived, activeTestId: null, nextAttempt: 1,
        nextAt: nextFormRun(form, timeZone, at), scheduleZone: timeZone,
      });
      return true;
    });
    if (matched) return;
  }
  await recordInbound(eventKey, receivedAt);
}

export function purgeInboundReceipts() {
  return purgeReceipts(new Date(now().getTime() - 7 * 24 * 60 * minute));
}

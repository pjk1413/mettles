import { addWithinLimit, PlanLimitError, workspacePlan, workspaceUsage } from "../billing";
import { deliverEmail, noticeEmail, queueEmail } from "../outbox";
import { env, now } from "../providers";
import { inWorkspaceTransaction } from "../workspaces";
import { addRecipient, preferences, recipientWithAddress, recipientsFor, setPreferences } from "./repo";
import { makeAlertLink } from "./service-links";
import { minuteOfDay } from "./service-time";
import { alertEmailInput, alertKind, type AlertPreferences } from "./types";

export async function alertSettingsFor(workspaceId: string) {
  const [settings, recipients, plan] = await Promise.all([
    preferences(workspaceId), recipientsFor(workspaceId), workspacePlan(workspaceId),
  ]);
  return { settings, recipients, plan };
}

export async function updateAlertSettings(workspaceId: string, settings: AlertPreferences) {
  const disabled = alertKind.options.filter(kind => !settings.enabled.includes(kind));
  await inWorkspaceTransaction(workspaceId, () => setPreferences({
    workspaceId, disabled, quietStart: minuteOfDay(settings.from), quietEnd: minuteOfDay(settings.until),
  }));
}

export async function addAlertRecipient(workspaceId: string, raw: string) {
  const parsed = alertEmailInput.safeParse(raw);
  if (!parsed.success) return "invalid";
  try {
    const result = await inWorkspaceTransaction(workspaceId, async () => {
      if (await recipientWithAddress(workspaceId, parsed.data)) return "saved";
      return addWithinLimit(workspaceId, "recipients", async id => (await workspaceUsage(id)).recipients, async id => {
        const recipient = await addRecipient(id, parsed.data, now());
        const href = await makeAlertLink(id, recipient.id, "confirm");
        const key = `alert/${recipient.id}/invite`;
        await queueEmail(key, "alert-invite", noticeEmail(recipient.address, href, {
          subject: "Confirm your Mettles alerts", text: ["Someone added you as an alert recipient in Mettles."],
          action: "Confirm alerts", note: "This link works for two days. If you weren’t expecting this, you can ignore it.",
        }), undefined, { workspaceId: id });
        return key;
      });
    });
    if (result === "saved") return result;
    await deliverEmail(result);
    return "added";
  } catch (error) {
    if (error instanceof PlanLimitError) return "limit";
    throw error;
  }
}

export async function sendTestAlerts(workspaceId: string) {
  const queued = await inWorkspaceTransaction(workspaceId, async () => {
    if (await workspacePlan(workspaceId) === "check") return [];
    const keys: string[] = [];
    const minute = Math.floor(now().getTime() / 60_000);
    const settings = new URL("/app/settings/alerts", env().WEB_URL).href;
    for (const recipient of await recipientsFor(workspaceId)) {
      if (!recipient.confirmedAt) continue;
      const stop = await makeAlertLink(workspaceId, recipient.id, "stop");
      const key = `alert/${recipient.id}/test/${minute}`;
      const email = noticeEmail(recipient.address, settings, {
        subject: "Mettles test alert", text: ["This is what an alert from Mettles looks like."],
        action: "Open alert settings", note: "You’re getting this because you confirmed this address.",
      });
      await queueEmail(key, "alert-test", {
        ...email, text: `${email.text}\n\nStop these alerts: ${stop}`,
        html: email.html.replace("</body>", `<p><a href="${stop}">Stop these alerts</a></p></body>`),
      }, undefined, { workspaceId });
      keys.push(key);
    }
    return keys;
  });
  await Promise.all(queued.map(key => deliverEmail(key)));
  return queued.length;
}

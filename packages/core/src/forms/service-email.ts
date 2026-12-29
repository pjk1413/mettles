import { randomUUID } from "node:crypto";
import { alertSettingsFor, makeAlertLink, quietRelease } from "../alerts";
import { queueIntegrations } from "../integrations";
import { cancelPendingFormAlerts, emailWasSent, escapeEmail, noticeEmail, queueEmail } from "../outbox";
import { env, now } from "../providers";
import type { SavedForm } from "./repo";

const steps = [
  "Open the site’s saved form entries and send any missed leads to the client.",
  "Check that the form still sends to the test address and the client’s inbox.",
  "Check that the sending address uses the client’s own domain.",
];

function missedEmail(form: SavedForm, domain: string, href: string, to: string, stop: string, rejected: boolean) {
  const subject = `Urgent: ${domain} form leads aren’t arriving`;
  const title = "Contact form leads aren’t arriving";
  const path = new URL(form.url).pathname;
  const detail = rejected ? `The form at ${path} did not deliver either test lead. The site rejected at least one submission.`
    : `The form at ${path} accepted two test leads, but neither arrived.`;
  const risk = "Real leads may be getting lost, and visitors won’t know.";
  const settings = new URL("/app/settings/alerts", href).href;
  const html = `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"></head>
  <body style="margin:0;background:#e9edfb;font:17px/1.5 'Schibsted Grotesk',system-ui;color:#16181d">
  <div style="padding:32px 16px"><main style="max-width:600px;margin:auto;background:#fff;border-radius:12px;overflow:hidden">
  <div style="background:#2347c5;color:#fff;padding:18px 28px;font-size:22px;font-weight:800">mettles</div>
  <div style="padding:30px 28px"><p style="font-weight:700;color:#a8270c;margin:0 0 8px">${escapeEmail(subject)}</p>
  <h1 style="font-size:32px;line-height:1.12;margin:0 0 14px">${escapeEmail(title)}</h1><p>${escapeEmail(detail)}</p>
  <h2 style="font-size:21px;margin:22px 0 6px">Does it matter?</h2><p>${escapeEmail(risk)}</p>
  <h2 style="font-size:21px;margin:22px 0 6px">What to do</h2><ol>${steps.map(step => `<li>${escapeEmail(step)}</li>`).join("")}</ol>
  <a href="${escapeEmail(href)}" style="display:inline-block;padding:12px 22px;background:#ff5a36;color:#16181d;font-weight:bold;border-radius:8px;text-decoration:none">Open this form</a>
  <p style="font-size:15px;color:#4b5161">You can <a href="${escapeEmail(settings)}" style="color:#2347c5">change your alert settings</a> at any time.</p>
  <p><a href="${escapeEmail(stop)}">Stop these alerts</a></p>
  </div></main></div></body></html>`;
  return { to, subject, text: [subject, title, detail, risk, ...steps, `Open this form: ${href}`, `Alert settings: ${settings}`, `Stop these alerts: ${stop}`].join("\n"), html };
}

export async function formNotice(form: SavedForm, domain: string, issueAt: Date, recovered: boolean, rejected = false) {
  const { settings, recipients, plan } = await alertSettingsFor(form.workspaceId);
  if (recovered) await cancelPendingFormAlerts(form.id, issueAt);
  if (plan === "check" || settings.disabled.includes("forms")) return;
  const at = now();
  const delayed = recovered ? quietRelease(settings, at) : undefined;
  const title = recovered ? "Test leads are arriving again" : "Contact form leads aren’t arriving";
  const href = new URL(`/app/sites/${encodeURIComponent(domain)}/forms/${form.id}`, env().WEB_URL).href;
  await queueIntegrations(form.workspaceId, [{
    sourceId: `${form.id}/${issueAt.getTime()}`, urgent: !recovered, href, sendAfter: delayed,
    context: { category: "forms", formId: form.id, siteId: form.siteId, due: issueAt.getTime() },
    event: { id: randomUUID(), event: recovered ? "issue.fixed" : "issue.opened", domain, tool: "forms", title,
      before: [], after: recovered ? ["Test lead arrived"] : ["Two test leads never arrived"] },
    advice: recovered ? undefined : steps[0],
  }]);
  for (const recipient of recipients) {
    if (!recipient.confirmedAt || recipient.confirmedAt > at) continue;
    const key = `alert/${recipient.id}/form/${form.id}/${issueAt.getTime()}`;
    if (recovered) {
      if (await emailWasSent(key + "/open")) await queueEmail(key + "/fixed", "alert", noticeEmail(recipient.address, href, {
        subject: `Fixed: ${domain} form leads are arriving`, text: [title], action: "Open this form", note: "This test measured delivery to your test address.",
        stop: await makeAlertLink(form.workspaceId, recipient.id, "stop"),
      }), delayed, { workspaceId: form.workspaceId });
    } else {
      const stop = await makeAlertLink(form.workspaceId, recipient.id, "stop");
      await queueEmail(key + "/open", "alert", missedEmail(form, domain, href, recipient.address, stop, rejected), undefined, { workspaceId: form.workspaceId });
    }
  }
}

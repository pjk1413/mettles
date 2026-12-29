import type { Email } from "../providers";

const linkEmail = {
  confirm: {
    subject: "Confirm your email",
    text: ["Use the button below to finish creating your Mettles account.", "The link works for one hour."],
    action: "Confirm my email",
    note: "Didn't sign up? You can ignore this email.",
  },
  reset: {
    subject: "Choose a new password",
    text: ["Someone asked to reset the password for this account. The link works for one hour and can be used once."],
    action: "Choose a password",
    note: "If this wasn't you, ignore this email. Your password hasn't changed.",
  },
} as const;

export function escapeEmail(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

export function noticeEmail(to: string, href: string, message: {
  subject: string; text: readonly string[]; action: string; note: string; stop?: string;
}, label?: string): Email {
  const paragraphs = message.text.map(line => `<p style="margin:0 0 16px">${escapeEmail(line)}</p>`).join("");
  return {
    to,
    subject: message.subject,
    text: ["Mettles", ...(label ? [label] : []), message.subject, ...message.text, `${message.action}: ${href}`, message.note,
      ...(message.stop ? [`Stop these alerts: ${message.stop}`] : [])].join("\n\n"),
    html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeEmail(message.subject)}</title></head>
<body style="margin:0;background:#e9edfb;color:#16181d;padding:32px 16px;min-height:100vh;box-sizing:border-box;font:17px/1.5 'Schibsted Grotesk',Arial,sans-serif">
<div style="max-width:600px;margin:auto;border-radius:12px;overflow:hidden;background:#fff">
<div style="background:#2347c5;color:#fff;padding:18px 28px;font-size:22px;font-weight:800">mettles</div>
<div style="padding:30px 28px 34px">
${label ? `<p style="margin:0 0 8px;color:#9e260f;font-weight:700;font-size:17px">${escapeEmail(label)}</p>` : ""}
<h1 style="margin:0 0 14px;font-size:32px;line-height:1.12;letter-spacing:-0.6px;overflow-wrap:anywhere">${escapeEmail(message.subject)}</h1>
${paragraphs}
<a href="${escapeEmail(href)}" style="display:inline-block;padding:12px 22px;margin-top:8px;border-radius:8px;font-weight:700;background:#ff5a36;color:#16181d;text-decoration:none">${escapeEmail(message.action)}</a>
<p style="margin:24px 0 0;font-size:15px;color:#4b5161">${escapeEmail(message.note)}</p>
${message.stop ? `<p><a href="${escapeEmail(message.stop)}">Stop these alerts</a></p>` : ""}
</div></div></body></html>`,
  };
}

export function accountEmail(to: string, purpose: keyof typeof linkEmail, href: string): Email {
  return noticeEmail(to, href, linkEmail[purpose]);
}

export function paymentEmail(to: string, href: string, plan: string, price: string, last4: string | null): Email {
  return noticeEmail(to, href, {
    subject: "Your payment didn't go through",
    text: [
      `We couldn't charge ${last4 ? `the card ending in ${last4}` : "your card"} for your ${plan} plan (${price}).`,
      "Watching continues for 3 more days. After that it pauses, and you won't get alerts until the payment goes through. Your sites and history are safe.",
    ],
    action: "Update card",
    note: "Questions? Reply to this email.",
  }, "Billing");
}

export function supportEmail(to: string, from: string, message: string): Email {
  return {
    to, subject: "Mettles support message",
    text: `From ${from}\n\n${message}`,
    html: `<p>From ${escapeEmail(from)}</p><p style="white-space:pre-wrap">${escapeEmail(message)}</p>`,
  };
}

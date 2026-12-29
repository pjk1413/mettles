import { escapeEmail } from "../outbox";
import { env, type Email } from "../providers";
import { mxChange, securityLosses, type Reading } from "../watching";
import type { AlertDelivery } from "./repo-events";

const escape = escapeEmail;

function readableDate(date: Date, zone: string) {
  return new Intl.DateTimeFormat("en-US", {
    month: "long", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short", timeZone: zone,
  }).format(date);
}

function valueText(value: Reading | null, zone: string): string {
  switch (value?.type) {
    case "security": return value.headers.map(header => `${header.name}: ${header.value ?? "Not set"}`).join("\n");
    case "links": return `${value.problems.length} of ${value.checked} links need fixing`;
    case "records": return value.values.length ? value.values.join("\n") : "No record";
    case "redirect": return `${value.protocol ? value.protocol + "//" : ""}${value.host}${value.path} · ${value.hops} redirects`;
    case "certificate": return `${value.problem ? "Certificate needs attention" : "Valid until"} ${readableDate(new Date(value.validTo), zone)}`;
    case "availability": return value.status ? `HTTP ${value.status}` : value.code === "site_timeout" ? "Timed out" : value.code === "no_address" ? "No address" : "Connection refused";
    default: return "No earlier result";
  }
}

function copy(item: AlertDelivery, zone: string, provider: string | null) {
  const { change, issue } = item;
  const { signal } = issue;
  const when = readableDate(change.occurredAt, zone);
  const dns = provider ?? "your DNS provider";
  if (change.kind === "fixed") {
    if (signal === "links") return {
      title: "The checked links are working again",
      intro: `The links recovered on ${readableDate(issue.closedAt ?? change.occurredAt, zone)}.`, why: "", steps: [],
    };
    const mx = signal === "mx";
    return {
      title: mx ? "Mail is going to the right server again" : signal === "availability" ? "The site is responding again" : "The earlier result returned",
      intro: mx ? `The old MX record returned on ${when}.` : `The check returned to its previous result on ${when}.`,
      why: mx ? "Messages sent in between may have gone to the other server. Ask the client whether anything is missing." : "",
      steps: [],
    };
  }
  if (signal === "certificate" && change.after?.type === "certificate") {
    return {
      title: change.milestone
        ? `The certificate expires in ${change.milestone} ${change.milestone === 1 ? "day" : "days"}`
        : "The certificate needs attention",
      intro: `The certificate ends on ${readableDate(new Date(change.after.validTo), zone)}.`,
      why: "Browsers may show visitors a security warning instead of the site.",
      steps: [
        "Sign in to the hosting account and look for SSL or certificates.",
        "If renewal is automatic, ask the host why it hasn't happened yet.",
        "If you renew by hand, install the new certificate.",
      ],
    };
  }
  if (signal === "security") return {
    title: "The site’s security headers changed",
    intro: `We confirmed the change on ${when}.`,
    why: "Browsers may no longer apply a protection the site had before.",
    steps: ["Open the site's HTTPS response settings.", "Restore the previous headers if the change wasn’t planned."],
  };
  if (signal === "links" && issue.after.type === "links") {
    const { problems, checked } = issue.after;
    return {
      title: `${problems.length} ${problems.length === 1 ? "link needs" : "links need"} fixing`,
      intro: `We checked ${checked} ${checked === 1 ? "link" : "links"}.`,
      why: "",
      steps: ["Update links whose destinations have changed. If nobody planned the change, take the link down for now."],
    };
  }
  if (signal === "mx") {
    return {
      title: {
        removed: "The MX records were removed", stopped: "The site no longer accepts incoming mail",
        started: "The site now accepts incoming mail", new_host: "Incoming mail now goes to a different server",
        changed: "The MX records changed",
      }[mxChange(change.before, change.after)],
      intro: `The MX records changed on ${when}. We checked twice before emailing you.`,
      why: "New messages may not reach the client's inbox, unless someone planned to move the mail.",
      steps: [
        "Ask the client whether they're changing mail providers.",
        `If not, sign in to ${dns} and restore the "before" records.`,
        "If the change was unexpected, review who has access to the DNS account.",
      ],
    };
  }
  if (signal === "availability") return {
    title: "The site isn't responding normally", intro: `We found the problem on ${when} and confirmed it with a second check.`,
    why: "Visitors may be unable to open the site.",
    steps: ["Check the site's address in a browser.", "Ask the hosting provider to investigate if it still doesn't respond."],
  };
  if (signal === "redirects") return {
    title: "The site's redirect changed", intro: `We confirmed the change on ${when}.`,
    why: "Visitors may be arriving somewhere you didn’t intend.",
    steps: ["Open the redirect settings at your host.", "Put back the intended destination if the change wasn't planned."],
  };
  const record = signal === "ns" ? "name server" : signal.toUpperCase();
  return {
    title: `The ${record} records changed`, intro: `The difference was confirmed on ${when}.`,
    why: "Mail or visitors may no longer reach the intended service.",
    steps: [`Open the site’s records at ${dns}.`, "Restore the previous value if the change wasn't planned."],
  };
}

const paragraph = (text: string) => `<p style="margin:0 0 16px">${escape(text)}</p>`;
const heading = (text: string) => `<h3 style="margin:22px 0 8px;font-size:19px">${escape(text)}</h3>`;
function button(label: string, href: string, tone: "primary" | "outline") {
  const style = tone === "primary" ? "background:#ff5a36;color:#16181d;border:2px solid #ff5a36" : "background:#fff;color:#16181d;border:2px solid #16181d";
  return `<a href="${escape(href)}" style="display:inline-block;padding:10px 16px;border-radius:8px;${style};font-weight:bold;text-decoration:none;margin:0 6px 8px 0">${escape(label)}</a>`;
}

function valueStrip(value: string, tint: string) {
  return `<pre style="white-space:pre-wrap;overflow-wrap:anywhere;margin:0 0 8px;padding:12px 14px;background:${tint};border-radius:6px;font:15px/1.5 monospace">${escape(value)}</pre>`;
}

function linkLabel(value: string) {
  const url = new URL(value);
  return url.hostname + (url.pathname === "/" ? "" : url.pathname) + url.search;
}

function linkEntries(item: AlertDelivery) {
  const value = item.issue.after;
  if (item.change.kind === "fixed" || value.type !== "links") return [];
  return value.problems.map(link => {
    const name = link.text || linkLabel(link.url);
    if (link.kind === "new_destination") return {
      title: `“${name}” goes somewhere new`,
      values: [`Before: ${link.before ? linkLabel(link.before) : "Unknown"}`, `Now: ${link.after ? linkLabel(link.after) : "Unknown"}`],
    };
    return {
      title: `“${name}” leads to a missing ${link.kind === "link_missing_file" ? "file" : "page"}`,
      values: [`${new URL(link.url).pathname}: ${link.statusCode ? `HTTP ${link.statusCode}` : "not found"}`],
    };
  });
}

export function alertEmail(rows: AlertDelivery[], to: string, timeZone: string, stop: string, expected: Map<string, string>, providers: Map<string, string | null>): Email {
  const onlyFixed = rows.every(row => row.change.kind === "fixed");
  const urgent = !onlyFixed && rows.some(row => row.change.kind !== "fixed" && row.change.urgency === "now");
  const prefix = onlyFixed ? "Fixed" : urgent ? "Urgent" : "Fix this week";
  const sites = [...new Set(rows.map(row => row.domain))];
  const subject = `${prefix}: ${sites[0]}${sites.length > 1 ? ` and ${sites.length - 1} more` : ""}`;
  const linksOnly = !onlyFixed && rows.every(item => item.issue.signal === "links");
  const displaySubject = linksOnly ? subject.replace(/^Fix this week:/u, "Links:") : subject;
  const text: string[] = ["Mettles", subject];
  const body: string[] = [];
  const summary = rows.length > 1;
  if (summary) {
    const intro = `${rows.length} ${onlyFixed ? "recoveries" : "updates"} across ${sites.length} ${sites.length === 1 ? "site" : "sites"}.`;
    body.push(paragraph(intro));
    text.push(intro);
  }
  for (const item of rows) {
    const fixed = item.change.kind === "fixed";
    const links = item.issue.signal === "links";
    const action = links ? "See all links" : fixed ? "See what happened" : item.issue.signal === "certificate" ? "See the fix" : "Open in Mettles";
    const open = new URL(`/app/sites/${encodeURIComponent(item.domain)}${links ? "/links" : fixed ? "" : `#issue-${item.issue.id}`}`, env().WEB_URL).href;
    const expectedHref = fixed ? undefined : expected.get(item.issue.id);
    const words = copy(item, timeZone, providers.get(item.domain) ?? null);
    const title = summary ? `${item.domain} · ${words.title}` : words.title;
    const headerChanges = !fixed && item.issue.signal === "security" ? securityLosses(item.issue.before, item.issue.after) : [];
    const values = links ? [] : headerChanges.length ? headerChanges.flatMap(({ before, after }) => [
      `Before: ${before.name}: ${before.value ?? "Not set"}`, `Now: ${after.name}: ${after.value ?? "Not set"}`,
    ]) : [...(fixed ? [] : [`Before: ${valueText(item.change.before, timeZone)}`]), `Now: ${valueText(item.change.after, timeZone)}`];
    text.push(title, words.intro, ...values);
    const tag = summary ? "h2" : "h1";
    body.push(`<${tag} style="margin:0 0 10px;font-size:${summary ? "25px" : "29px"};line-height:1.15">${escape(title)}</${tag}>`, paragraph(words.intro),
      ...values.map((value, index) => valueStrip(value, fixed ? "#e9edfb" : index === 0 ? "#f2f3f6" : "#ffe1d9")));
    for (const entry of linkEntries(item)) {
      text.push(entry.title, ...entry.values);
      body.push(heading(entry.title), ...entry.values.map((value, index) => valueStrip(value, index === 0 ? "#f2f3f6" : "#ffe1d9")));
    }
    if (words.why) {
      if (!fixed) { body.push(heading("Does it matter?")); text.push("Does it matter?"); }
      body.push(paragraph(words.why));
      text.push(words.why);
    }
    if (words.steps.length) {
      body.push(heading("What to do"), `<ol style="padding-left:22px;margin:0 0 18px">${words.steps.map(step => `<li>${escape(step)}</li>`).join("")}</ol>`);
      text.push("What to do", ...words.steps.map((step, index) => `${index + 1}. ${step}`));
    }
    body.push(button(action, open, "primary"));
    text.push(`${action}: ${open}`);
    if (expectedHref) {
      body.push(button("This was expected", expectedHref, "outline"));
      text.push(`This was expected: ${expectedHref}`);
    }
    if (links && !fixed) { const note = "We send broken links together, once a day."; text.push(note); body.push(paragraph(note)); }
    if (item.change.milestone && item.change.milestone > 1) {
      const next = item.change.milestone === 30 ? 14 : item.change.milestone === 14 ? 7 : 1;
      const note = `We’ll remind you again ${next} ${next === 1 ? "day" : "days"} before it expires.`;
      body.push(paragraph(note));
      text.push(note);
    }
    if (summary) body.push('<hr style="border:0;border-top:1px solid #d5d9e3;margin:22px 0">');
  }
  const settings = new URL("/app/settings/alerts", env().WEB_URL).href;
  text.push(`Change alert settings: ${settings}`, `Stop these alerts: ${stop}`);
  return {
    to, subject, text: text.join("\n\n"),
    html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(subject)}</title></head>
<body style="margin:0;background:#e9edfb;color:#16181d;padding:18px 12px;font:17px/1.5 'Schibsted Grotesk',Arial,sans-serif">
<div style="max-width:680px;margin:auto;background:#fff;border-radius:12px;overflow:hidden">
<div style="background:#2347c5;color:#fff;padding:18px 26px;font-size:22px;font-weight:800">mettles</div>
<div style="padding:26px;overflow-wrap:anywhere"><p style="margin:0 0 10px;color:${onlyFixed ? "#1d5c8a" : urgent ? "#a8270c" : "#2347c5"};font-size:16px;font-weight:bold">${escape(displaySubject)}</p>
${body.join("")}
<p style="margin:20px 0 0;font-size:15px"><a style="color:#2347c5" href="${escape(settings)}">Change alert settings</a>
 · <a style="color:#2347c5" href="${escape(stop)}">Stop these alerts</a></p>
</div></div></body></html>`,
  };
}

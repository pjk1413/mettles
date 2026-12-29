import type { workspaceForms } from "../forms";
import type { LinkSiteStats } from "../link-pages";
import type { Signal, SiteDetail } from "../watching";
import type { ReportSection } from "./types";

type Forms = Awaited<ReturnType<typeof workspaceForms>>;
type Row = { label: string; text: string; state: "good" | "quiet" | "problem" };
type Entry = { at: Date; title: string; impact: string };
const sectionsForSignal: Record<Signal, ReportSection> = {
  spf: "mail", dmarc: "mail", mx: "mail", dkim: "mail", ns: "mail", a: "mail", aaaa: "mail", cname: "mail", txt: "mail",
  certificate: "web", redirects: "web", availability: "web", links: "links", security: "security",
};
const titles: Record<Signal, string> = {
  spf: "SPF", dmarc: "DMARC", mx: "Mail routing", dkim: "DKIM", ns: "Name servers", a: "DNS", aaaa: "DNS", cname: "DNS", txt: "DNS",
  certificate: "Certificate", redirects: "Redirects", availability: "Availability", links: "Links", security: "Security headers",
};
const meanings: Record<ReportSection, string> = {
  mail: "These records help route and authenticate mail and web traffic.",
  web: "Visitors rely on this check to reach the site securely.",
  links: "Visitors may be affected when a destination changes.",
  forms: "Test leads help show whether form delivery is working.",
  security: "These headers tell browsers which protections to use.",
};

function row(label: string, text: string, state: Row["state"] = "quiet"): Row {
  return { label, text, state };
}

function siteRow(detail: SiteDetail, label: string, signals: Signal[], kind: SiteDetail["settings"][number]["kind"], good: string) {
  const monitor = detail.settings.find(setting => setting.kind === kind);
  if (detail.site.pausedAt) return row(label, "Checks paused");
  if (!monitor?.enabled) return row(label, "Not checked");
  if (detail.problems.some(issue => signals.includes(issue.signal))) return row(label, "Needs attention", "problem");
  if (monitor.lastState === "pending") return row(label, "Waiting for confirmation");
  const readings = detail.readings.filter(candidate => signals.includes(candidate.signal));
  if (!readings.some(candidate => candidate.value)) return row(label, "Waiting for a result");
  if (readings.some(candidate => candidate.value?.type === "availability" && !candidate.value.available)) {
    return row(label, "Site did not respond normally");
  }
  if (readings.some(candidate => !candidate.value || ("problem" in candidate.value && candidate.value.problem))) {
    return row(label, "Some results could not be verified");
  }
  return row(label, good, "good");
}

function linkRow(links: LinkSiteStats) {
  if (!links.pages) return row("Links", "No pages are being checked");
  if (links.failedPages) return row("Links", `Couldn’t check ${links.failedPages} ${links.failedPages === 1 ? "page" : "pages"}`);
  if (links.problems) return row("Links", `${links.problems} need attention`, "problem");
  if (!links.total) return row("Links", "Waiting for a result");
  if (links.pending) return row("Links", "Waiting for confirmation");
  const unknown = links.unknown ? `. ${links.unknown} could not be checked` : "";
  return row("Links", `${links.working} working${unknown}`, links.unknown ? "quiet" : "good");
}

function formRow(forms: Forms) {
  if (!forms.length) return row("Forms", "No form tests are set up");
  const testing = forms.filter(({ form, proof, sitePausedAt }) => form.enabledAt && proof === "proved" && !form.pausedAt && !sitePausedAt);
  const problems = forms.filter(({ form }) => form.issueAt).length;
  if (problems) return row("Forms", `${problems} ${problems === 1 ? "form needs" : "forms need"} attention`, "problem");
  if (!testing.length) return row("Forms", "No active form tests");
  const arrivals = testing.filter(({ form }) => form.lastArrivedAt).length;
  return row("Forms", `Test leads have arrived for ${arrivals} of ${testing.length} active forms`, arrivals === testing.length ? "good" : "quiet");
}

function recentHistory(detail: SiteDetail, selected: ReportSection[], forms: Forms, cutoff: Date) {
  const entries: Entry[] = [];
  for (const { change, signal } of detail.changes) {
    const type = signal ?? (change.kind === "renewed" || change.kind === "reminder" ? "certificate" : null);
    if (!type || !selected.includes(sectionsForSignal[type]) || change.occurredAt < cutoff) continue;
    const effect = { opened: "changed", fixed: "recovered", renewed: "renewed", reminder: "expires soon", expected: "marked as expected", undone: "reopened" }[change.kind];
    entries.push({ at: change.occurredAt, title: `${titles[type]} ${effect}`, impact: meanings[sectionsForSignal[type]] });
  }
  for (const { form } of forms) {
    if (form.issueAt && form.issueAt >= cutoff) {
      entries.push({ at: form.issueAt, title: "A form stopped delivering", impact: meanings.forms });
    }
  }
  return entries.sort((a, b) => b.at.getTime() - a.at.getTime());
}

export function reportContent(detail: SiteDetail, selected: ReportSection[], at: Date, timeZone: string, links: LinkSiteStats | null, forms: Forms) {
  const data: Row[] = [];
  if (selected.includes("mail")) {
    data.push(siteRow(detail, "Mail records", ["spf", "dmarc", "mx", "dkim"], "records", "No unexpected changes"));
    data.push(siteRow(detail, "DNS", ["ns", "a", "aaaa", "cname", "txt"], "records", "No unexpected changes"));
  }
  if (selected.includes("web")) {
    const valid = detail.readings.find(({ signal }) => signal === "certificate")?.value;
    const certificate = valid?.type === "certificate" ? new Date(valid.validTo) : null;
    const expires = certificate && Number.isFinite(certificate.getTime())
      ? `Valid until ${new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", timeZone }).format(certificate)}` : "No unexpected changes";
    data.push(siteRow(detail, "Security certificate", ["certificate"], "certificate", expires));
    data.push(siteRow(detail, "Redirects", ["redirects"], "web", "No unexpected changes"));
    data.push(siteRow(detail, "Availability", ["availability"], "web", "Responding normally"));
  }
  if (links) data.push(detail.site.pausedAt ? row("Links", "Checks paused") : linkRow(links));
  if (selected.includes("forms")) data.push(formRow(forms));
  if (selected.includes("security")) data.push(siteRow(detail, "Security headers", ["security"], "security", "No unexpected changes"));
  return { readings: data, changes: recentHistory(detail, selected, forms, new Date(at.getTime() - 30 * 86_400_000)) };
}

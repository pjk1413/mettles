import type { CheckValue, ResultTool, ResultView } from "@mettles/core/results";

export const toolTitles: Record<ResultTool, string> = { mail: "Mail", domain: "Domain", links: "Links", security: "Security" };
type State = "pass" | "problem" | "unknown" | "not_checked" | "advice";
export type SummaryItem = { tool: ResultTool; status: State; title: string; detail: string };

const mailTitles = { spf: "SPF", mx: "MX", dmarc: "DMARC", dkim: "DKIM" };
const domainTitles = { name_servers: "Name servers", certificate: "Certificate", redirects: "Redirects", availability: "Availability" };

function summarize(value: CheckValue): SummaryItem[] {
  switch (value.tool) {
    case "mail":
      return value.data.findings.map(finding => {
        const name = mailTitles[finding.kind];
        const title = finding.code === "dmarc_missing" ? "There's no DMARC record"
          : finding.status === "problem" ? `${name} needs fixing` : name;
        const detail = finding.code === "dmarc_missing" ? "Receivers get no instructions for mail that fakes this domain."
          : finding.code === "mx_no_mail" ? "This domain says it accepts no mail."
          : finding.status === "pass" ? "The record passed the check."
          : finding.status === "not_checked" ? "Add your selector on the mail page to check DKIM."
          : finding.status === "unknown" ? "We couldn't get a complete answer from DNS."
          : finding.status === "advice" ? "This record could be stronger." : "The mail record did not pass.";
        return { tool: value.tool, status: finding.status, title, detail };
      });
    case "domain":
      return value.data.findings.map(finding => {
        const name = domainTitles[finding.kind];
        const detail = finding.kind === "certificate" && finding.status === "pass" && value.data.certificate
          ? `Valid until ${new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(value.data.certificate.validTo))}`
          : finding.status === "pass" ? "The check passed." : finding.status === "unknown" ? "We couldn't get a complete answer."
          : finding.status === "advice" ? "The certificate is due for renewal soon." : "The check found something to fix.";
        return { tool: value.tool, status: finding.status, title: finding.status === "problem" ? `${name} needs attention` : name, detail };
      });
    case "links": {
      const links = value.data.links;
      const passing = links.filter(link => link.status === "pass").length;
      if (!links.length) return [{
        tool: "links", status: value.data.status, title: "Links",
        detail: value.data.code === "links_empty" ? "We found no eligible links on the page."
          : value.data.code === "links_not_html" ? "The page isn't HTML."
          : value.data.code === "links_page_too_large" ? "The page was too large to read." : "We couldn't open the page to check its links.",
      }];
      const items: SummaryItem[] = links.flatMap(link => {
        if (link.status === "pass") return [];
        return [{
          tool: "links", status: link.status,
          title: link.status === "problem" ? (link.code === "link_missing_file" ? "One link leads to a missing file" : "One link leads to a missing page")
            : (link.text || "Link"),
          detail: link.status === "problem" ? `The "${link.text || link.url}" link on the home page returns an error.` : "We couldn't check where this link goes.",
        }];
      });
      if (passing) items.push({ tool: "links", status: "pass", title: `${passing} ${passing === 1 ? "link" : "links"}`, detail: "These links opened." });
      return items;
    }
    case "security": {
      const missing = value.data.findings.filter(finding => finding.status === "problem");
      const hsts = missing.some(finding => finding.name === "strict-transport-security");
      const title = hsts ? "Browsers aren't told to always use HTTPS"
        : missing.length === 1 ? "One security header is missing" : "Security headers";
      const detail = hsts ? "The Strict-Transport-Security header is missing."
        : missing.length ? `${missing.length} of the six protections we checked are missing.`
        : value.data.status === "unknown" ? "We couldn't read the headers from the final HTTPS page."
        : value.data.status === "advice" ? "The page has headers that could be stronger." : "The six protections we checked are in place.";
      return [{ tool: "security", status: value.data.status, title, detail }];
    }
  }
}

export function summary(result: ResultView): SummaryItem[] {
  return result.parts.flatMap(part => {
    if (part.status !== "done") return [];
    return part.value && part.value.tool !== "unavailable" ? summarize(part.value)
      : [{ tool: part.tool, status: "unknown", title: toolTitles[part.tool], detail: "We couldn't finish this check." }];
  });
}

export function problemCount(items: SummaryItem[]): number {
  return items.filter(item => item.status === "problem").length;
}

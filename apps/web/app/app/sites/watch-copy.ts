import { mxChange, securityLosses, type Reading, type Signal, type SiteIssue } from "@mettles/core/watching";

const records: Record<Signal, string> = {
  mx: "MX", ns: "Name server", spf: "SPF", dmarc: "DMARC", dkim: "DKIM",
  a: "A", aaaa: "AAAA", cname: "CNAME", txt: "TXT",
  certificate: "Certificate", redirects: "Redirect", availability: "Availability", links: "Links", security: "Security headers",
};

export function recordName(signal: Signal) {
  return records[signal];
}

export function dateTime(date: Date, timeZone: string) {
  return new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", hour: "numeric", minute: "2-digit", timeZone }).format(date);
}

export function calendarDate(date: Date, timeZone: string) {
  return new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", timeZone }).format(date);
}

export function foundWhen(date: Date, at: Date, timeZone: string) {
  const elapsed = Math.floor((at.getTime() - date.getTime()) / 60_000);
  if (elapsed < 1) return "just now";
  if (elapsed < 60) return `${elapsed} minute${elapsed === 1 ? "" : "s"} ago`;
  return dateTime(date, timeZone);
}

export function showReading(reading: Reading | null, timeZone: string): string {
  if (!reading) return "No earlier result";
  switch (reading.type) {
    case "records":
      return reading.values.length ? reading.values.join("\n") : "No record";
    case "security":
      return reading.headers.map(header => `${header.name}: ${header.value ?? "Not set"}`).join("\n");
    case "links":
      return `${reading.problems.length} of ${reading.checked} links need fixing`;
    case "certificate": {
      const note = reading.problem === "cert_expired" ? "Expired" : reading.problem === "cert_wrong_name" ? "Wrong name, expires"
        : reading.problem ? "Untrusted, expires" : "Valid until";
      return `${note} ${dateTime(new Date(reading.validTo), timeZone)}`;
    }
    case "redirect":
      return `${reading.protocol ? reading.protocol + "//" : ""}${reading.host}${reading.path} · ${reading.hops} redirect${reading.hops === 1 ? "" : "s"}`;
    case "availability":
      if (reading.status) return `HTTP ${reading.status}`;
      if (reading.code === "site_timeout") return "Timed out";
      return reading.code === "no_address" ? "No address" : "Connection refused";
  }
}

export function issueTitle(issue: SiteIssue, at: Date): string {
  const { signal, after } = issue;
  if (after.type === "security") {
    const count = securityLosses(issue.before, after).length;
    return count === 1 ? "A security header was removed or weakened" : `${count} security headers were removed or weakened`;
  }
  if (after.type === "links") return `${after.problems.length} ${after.problems.length === 1 ? "link needs" : "links need"} fixing`;
  if (signal === "mx") return {
    removed: "The MX records were removed", stopped: "The site no longer accepts incoming mail",
    started: "The site now accepts incoming mail", new_host: "Incoming mail goes to a different server",
    changed: "The MX records changed",
  }[mxChange(issue.before, after)];
  if (after.type === "certificate") {
    if (after.problem === "cert_expired") return "The certificate expired";
    if (after.problem === "cert_wrong_name") return "The certificate is for a different name";
    if (after.problem) return "Browsers don't trust the certificate";
    const days = Math.max(1, Math.ceil((Date.parse(after.validTo) - at.getTime()) / 86_400_000));
    return `The certificate expires in ${days} day${days === 1 ? "" : "s"}`;
  }
  if (after.type === "redirect") return issue.urgency === "now"
    ? "Visitors are sent to a different website" : "The site's redirect path changed";
  if (signal === "availability") return "The site isn't responding normally";
  if (after.type === "records" && !after.values.length && ["spf", "dmarc", "dkim"].includes(signal)) {
    return `The ${recordName(signal)} record was removed`;
  }
  return signal === "ns" ? "The name servers changed" : `The ${recordName(signal)} record changed`;
}

export function fixCopy(issue: SiteIssue, domain: string, provider: string | null, timeZone: string) {
  const { signal, before, after } = issue;
  if (after.type === "security") return {
    why: "Browsers may no longer apply protections the site had before.",
    steps: ["Open your host’s HTTPS response settings.", "Check which headers changed and restore the previous values if the change wasn’t planned."],
  };
  if (after.type === "certificate") return {
    why: after.problem ? "Browsers may show visitors a security warning instead of the site."
      : `After ${dateTime(new Date(after.validTo), timeZone)}, browsers will show visitors a security warning instead of the site.`,
    steps: [
      "Sign in to the hosting account and look for SSL or certificates.",
      "If renewal is automatic, ask the host why it hasn't happened yet.",
      "If you renew by hand, do it now and install the new certificate.",
    ],
  };
  if (after.type === "redirect") return {
    why: "Visitors may be arriving somewhere you didn't intend.",
    steps: [
      "Open the redirect settings at your host.",
      "Check the rule for the site's main address and put back the intended destination.",
      "Open the site in a browser to check the new route.",
    ],
  };
  if (after.type === "availability") return {
    why: "Visitors may be unable to open the site.",
    steps: [
      "Check your hosting status and open the site in a browser.",
      "Ask your host to investigate if the site still doesn't respond.",
    ],
  };
  const where = provider ? `${provider}. That's where this site's DNS is managed, going by its name servers.` : "your DNS provider.";
  if (signal === "mx") return {
    why: mxChange(before, after) === "stopped" ? "This MX record tells senders the site doesn’t accept mail."
      : "New messages may not be reaching the client's inbox, unless someone planned a mail move.",
    steps: [
      'Ask the client whether they’re changing mail providers. If they are, choose “This was expected”.',
      `Sign in to ${where}`,
      before?.type === "records" && before.values.length ? `Set the MX records back to ${before.values.join(", ")}.` : "Put back the MX records your mail provider gave you.",
      "If the change was unexpected, review who has access to the DNS account.",
    ],
  };
  return {
    why: signal === "dmarc" ? "Receivers may no longer get the right instructions for mail that fakes this domain."
      : signal === "spf" || signal === "dkim" ? "Mail receivers may have trouble verifying messages sent from this domain."
      : "Mail or visitors may go somewhere you didn't intend when this record changes.",
    steps: [
      `Sign in to ${where}`,
      `Open the DNS records for ${domain}.`,
      before?.type === "records" && before.values.length ? `Put back the ${recordName(signal)} value you had before.`
        : `Check the ${recordName(signal)} value against the instructions from your provider.`,
    ],
  };
}

import type { FindingText } from "./types";

export const mailText: Record<string, FindingText> = {
  spf_missing: {
    title: "There's no SPF record", why: "Mail receivers have no SPF list of servers allowed to send for this domain.",
    steps: ["Find the SPF settings for each service that sends your mail.", "Combine the services' instructions into one TXT record at the domain."],
  },
  spf_multiple: {
    title: "There is more than one SPF record", why: "Mail receivers need one SPF policy to decide which senders to trust.",
    steps: ["Find the TXT records that start with v=spf1.", "Combine the approved senders into one SPF record and remove the extra SPF records."],
  },
  spf_invalid: {
    title: "The SPF record has a syntax error", why: "Mail receivers may be unable to read the record.",
    steps: ["Compare each part with your mail providers' SPF instructions.", "Fix the invalid part in your existing TXT record and save it."],
  },
  spf_lookup_limit: {
    title: "SPF asks for too many DNS lookups", why: "Receivers stop evaluating SPF after ten DNS lookups.",
    steps: ["List the services that still send mail for this domain.", "Remove obsolete SPF mechanisms or ask the sender to reduce its includes."],
  },
  spf_lookup_unknown: { title: "SPF couldn't be checked", why: "One of the DNS lookups or sender-dependent includes could not be checked here." },
  spf_loop: {
    title: "The SPF record goes in a circle", why: "An include or redirect refers back to a policy that was already read.",
    steps: ["Follow the SPF includes and redirects until a domain repeats.", "Remove the circular reference while keeping the required senders."],
  },
  spf_include_invalid: {
    title: "An SPF reference has no valid policy", why: "The include or redirect points to a domain without a readable SPF record.",
    steps: ["Check the referenced domain against the sender's SPF instructions.", "Correct the reference or remove it if that service no longer sends mail."],
  },
  spf_all_open: {
    title: "SPF allows any sender", why: "Mail receivers that use SPF will treat any source as authorized.",
    steps: ["Confirm that you have listed every service that sends mail for this domain.", "Remove the open all rule and choose the ending your mail service recommends."],
  },
  spf_all_neutral: {
    title: "SPF gives no instruction for other senders", why: "The ?all ending leaves mail receivers without an SPF decision for unlisted senders.",
    steps: ["Confirm the list of services that send for the domain.", "Choose the SPF ending your mail provider recommends."],
  },
  spf_all_missing: {
    title: "SPF has no ending for other senders", why: "The policy gives no SPF decision for senders it did not list.",
    steps: ["Confirm your approved sending services.", "Add the SPF ending your mail provider recommends."],
  },
  spf_valid: { title: "SPF passed", why: "The domain has one readable SPF record within the DNS lookup limit." },
  mx_missing: {
    title: "There are no MX records", why: "Some receivers try the domain's web address to deliver mail when MX is absent.",
    steps: ["If the domain receives mail, find the exact MX hosts and priorities from your mail provider.", "Add those MX records at the domain."],
  },
  mx_no_mail: { title: "The domain accepts no mail", why: "The single null MX record explicitly tells senders this domain does not receive mail." },
  mx_invalid_null: {
    title: "The null MX record conflicts with the mail settings", why: "A null MX record must stand alone with priority zero.",
    steps: ["Confirm whether the domain should receive mail.", "Keep either the single null MX record or the MX records for your mail provider."],
  },
  mx_invalid_host: {
    title: "An MX record doesn't name a mail server", why: "An MX destination must be a host name.",
    steps: ["Find the mail server name from your mail provider.", "Replace the invalid MX destination with that name."],
  },
  mx_no_address: {
    title: "An MX host has no address", why: "Senders cannot connect to a mail server that has no DNS address.",
    steps: ["Check the MX host for a typo.", "Use the host listed by your mail provider or restore its address record."],
  },
  mx_alias: {
    title: "An MX host is an alias", why: "Mail receivers expect MX records to point directly to mail server names.",
    steps: ["Confirm the correct destination with your mail provider.", "Update the MX record to point directly to that host."],
  },
  mx_lookup_unknown: { title: "MX couldn't be checked", why: "A DNS lookup for the mail servers did not give a complete answer." },
  mx_valid: { title: "MX passed", why: "The listed mail servers have DNS addresses." },
  dmarc_missing: {
    title: "DMARC: missing", why: "Without it, receivers get no instructions for mail that fakes your domain, and you get no reports about it.",
    steps: ["Open the DNS records for this domain and add a new TXT record.", "Copy the name and value shown. Use a reporting mailbox that exists, then save."],
  },
  dmarc_multiple: {
    title: "There is more than one DMARC record", why: "Receivers need a single DMARC policy for this domain.",
    steps: ["Find the duplicate TXT records at the DMARC name.", "Keep the policy you use and remove the duplicates."],
  },
  dmarc_invalid_policy: {
    title: "The DMARC policy is missing or unreadable", why: "Receivers need a valid policy to handle mail that fails DMARC.",
    steps: ["Open the DMARC TXT record.", "Set p to none, quarantine, or reject according to the policy you intend. Check sp too if this domain uses an inherited policy."],
  },
  dmarc_watch_only: {
    title: "DMARC is set to watch only", why: "The p=none policy collects information without asking receivers to block failing mail.",
    steps: ["Review the reports until your legitimate mail is passing.", "Tighten the policy when you are ready."],
  },
  dmarc_no_reports: {
    title: "DMARC reports have no destination", why: "Without rua, receivers have no address to send aggregate reports.",
    steps: ["Choose a mailbox that can receive aggregate reports.", "Add it to rua in the DMARC record."],
  },
  dmarc_lookup_unknown: { title: "DMARC couldn't be checked", why: "The domain's name servers didn't give a complete answer." },
  dmarc_valid: { title: "DMARC passed", why: "A readable policy and a reporting destination were found." },
  dkim_needs_selector: { title: "DKIM: not checked", why: "Your mail provider's DKIM settings show the selector. It's often a short word such as s1." },
  dkim_missing: {
    title: "DKIM key is missing", why: "Receivers cannot verify mail signed with this selector.",
    steps: ["Confirm the selector and public key in your mail provider's settings.", "Publish the DNS record the provider gives you at that selector."],
  },
  dkim_empty_key: {
    title: "The DKIM key is empty", why: "An empty p value tells receivers that this key has been revoked.",
    steps: ["Check which DKIM selector is active at your mail provider.", "Publish the public key for the active selector."],
  },
  dkim_invalid_key: {
    title: "The DKIM key cannot be read", why: "A missing or malformed public key prevents receivers verifying signatures.",
    steps: ["Copy the current DKIM record from your mail provider.", "Replace the malformed record, keeping the complete key in the DNS value."],
  },
  dkim_multiple: {
    title: "This selector has more than one DKIM record", why: "A selector should identify one public key.",
    steps: ["Check which key your mail provider uses at this selector.", "Remove the other DKIM records at that selector."],
  },
  dkim_rsa_too_short: {
    title: "The DKIM RSA key is too short", why: "The key is shorter than 1,024 bits and receivers may reject it.",
    steps: ["Ask your mail provider to rotate to a longer signing key.", "Publish its replacement public key using the new selector."],
  },
  dkim_rsa_1024: {
    title: "The DKIM RSA key could be stronger", why: "The key is 1,024 bits.",
    steps: ["Ask your mail provider about rotating to a 2,048-bit key."],
  },
  dkim_lookup_unknown: { title: "DKIM couldn't be checked", why: "The DNS lookup for this selector did not give a complete answer." },
  dkim_valid: { title: "DKIM passed", why: "The selected DNS record contains a readable public key." },
};

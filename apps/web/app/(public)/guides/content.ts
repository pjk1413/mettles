type Guide = {
  path: string;
  title: string;
  description: string;
  highlight: number;
  parts: readonly (readonly [value: string, label: string, description: string])[];
  section: string;
  tips: readonly { title: string; text: string; code?: string }[];
};

export const guides = {
  SPF: {
    path: "/guides/spf",
    title: "What an SPF record does, and how to fix one",
    description: "It lists the services that are allowed to send mail for your domain.",
    highlight: 1,
    parts: [
      ["v=spf1", "It's an SPF record", "It must come first."],
      ["include:_spf.mailhost.example", "This service can send", "Add one for each service you use."],
      ["-all", "Nobody else can", "A softer version, ~all, marks others as suspicious."],
    ],
    section: "Three mistakes that break it",
    tips: [
      { title: "Two SPF records", text: "A domain can have only one. Combine them into a single line." },
      { title: "More than 10 lookups", text: "Each include can trigger others. Past 10, receivers may ignore the record. Remove services you no longer use." },
      { title: "Ending in +all", text: "This lets anyone send as you. Change it to ~all or -all." },
    ],
  },
  DKIM: {
    path: "/dkim",
    title: "What a DKIM record does, and how to find yours",
    description: "It holds the public key that proves a message really came from you and wasn't altered.",
    highlight: 2,
    parts: [
      ["v=DKIM1;", "It's a DKIM record", "It lives at selector._domainkey."],
      ["k=rsa;", "The type of key", "RSA is the most common."],
      ["p=MIIBIjANBg…", "The public key", "If this is empty, the key has been switched off."],
    ],
    section: "Find your selector",
    tips: [
      { title: "Look in your mail provider's settings", text: 'Search its help for "DKIM". The selector is often a short word such as s1 or google.' },
      { title: "Or open a message you sent", text: "View the original message and find DKIM-Signature. The selector follows s=." },
      { title: "Expect more than one", text: "Each service that sends for you, such as a newsletter tool, usually has its own." },
    ],
  },
  DMARC: {
    path: "/dmarc",
    title: "What a DMARC record does, and how to add one",
    description: "It tells other mail systems what to do with messages that pretend to come from you.",
    highlight: 1,
    parts: [
      ["v=DMARC1;", "It's a DMARC record", "It must come first."],
      ["p=quarantine;", "Send fakes to spam", "The other choices are none and reject."],
      ["rua=mailto:…", "Send me reports", "A mailbox you read."],
    ],
    section: "Tighten it in three moves",
    tips: [
      { title: "First, only watch", code: "p=none", text: "Nothing gets blocked. Read the reports until every real sender passes." },
      { title: "Then, send fakes to spam", code: "p=quarantine", text: "A safe middle step if you missed a sender." },
      { title: "Finally, refuse them", code: "p=reject", text: "Mail that fails the check is turned away by systems that honor DMARC." },
    ],
  },
  MX: {
    path: "/mx",
    title: "What MX records do, and how to check them",
    description: "They tell other mail systems which server receives mail for your domain.",
    highlight: 1,
    parts: [
      ["10", "Try this one first", "Lower numbers go first."],
      ["mx1.mailhost.example", "Deliver mail here", "It must be a name, not an IP address."],
    ],
    section: "Three things that go wrong",
    tips: [
      { title: "An old server is still listed", text: "After a move, leftover records can send some mail to the wrong place." },
      { title: "The name leads nowhere", text: "If the server's name has no address, mail to it will fail." },
      { title: "The domain gets no mail", text: 'If that is on purpose, publish a single record, "0 .", so senders know right away.' },
    ],
  },
} as const satisfies Record<string, Guide>;

export type GuideType = keyof typeof guides;

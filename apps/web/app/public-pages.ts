import type { Metadata } from "next";
import { guides } from "./(public)/guides/content";

const pages = {
  "/": ["Free website checks", "Check mail, DNS, certificates, links and security headers for a domain. See what needs fixing and what to do next."],
  "/watch": ["Watch your websites", "Run the same checks regularly and hear about changes before a client calls."],
  "/pricing": ["Pricing", "Compare free checks and the Solo, Studio and Agency Watch plans."],
  "/support": ["Support", "Find answers about free checks and Watch, or send a message to Mettles."],
  "/terms": ["Terms of service", "Read the terms for using Mettles free checks and Watch."],
  "/privacy": ["Privacy policy", "See what Mettles keeps, how long we keep it and how to download or delete your data."],
  "/notify": ["Get notified about Watch", "Join the launch list for one email when paid Watch plans open."],
  "/notify/done": ["You're on the Watch list", "Your launch list signup is done. We'll email you once when paid Watch plans open."],
  [guides.SPF.path]: [guides.SPF.title, guides.SPF.description],
  [guides.DKIM.path]: [guides.DKIM.title, guides.DKIM.description],
  [guides.DMARC.path]: [guides.DMARC.title, guides.DMARC.description],
  [guides.MX.path]: [guides.MX.title, guides.MX.description],
} as const;

export const publicPaths = Object.keys(pages);

export function pageMetadata(path: keyof typeof pages): Metadata {
  const [title, description] = pages[path];
  return { title: `${title} | Mettles`, description, alternates: { canonical: path } };
}

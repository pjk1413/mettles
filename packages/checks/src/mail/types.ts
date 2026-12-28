import { z } from "zod";
import { parseDomain } from "../domain";
import type { Network } from "../net";
import type { Status } from "../types";

const selectorLabel = /^(?!-)[a-z0-9-]{1,63}(?<!-)$/i;

export const mailInput = z.strictObject({
  domain: z.string().max(1024).transform((value, ctx) => {
    const parsed = parseDomain(value);
    if (parsed.ok) return parsed.domain;
    ctx.addIssue({ code: "custom", message: "Enter a domain." });
    return z.NEVER;
  }),
  selector: z.string().max(253).refine(value => value.split(".").every(label => selectorLabel.test(label)), "Enter a DKIM selector.").optional(),
}).refine(({ domain, selector }) => !selector || `${selector}._domainkey.${domain}`.length <= 253, {
  path: ["selector"], message: "Enter a shorter DKIM selector.",
});

export type MailInput = z.infer<typeof mailInput>;
export type MailKind = "spf" | "mx" | "dmarc" | "dkim";
export type MailPart = { code: string; value: string };
export type MailFinding = {
  kind: MailKind;
  status: Status;
  code: string;
  raw: string[];
  parts: MailPart[];
  lookups?: number;
  lookupsAtLeast?: boolean;
  inheritedFrom?: string;
  policy?: "none" | "quarantine" | "reject";
  keyBits?: number;
};

export type Lookup = Network["dns"];

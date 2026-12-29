import { z } from "zod";

export const alertKind = z.enum(["mail_dns", "certificate", "availability", "redirects", "forms", "links", "jobs", "security"]);
export type AlertKind = z.infer<typeof alertKind>;

export const alertPreferencesInput = z.object({
  enabled: z.array(alertKind).max(8),
  from: z.union([z.literal(""), z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/u)]),
  until: z.union([z.literal(""), z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/u)]),
}).refine(({ from, until }) => Boolean(from) === Boolean(until) && (!from || from !== until), {
  message: "Choose two different times, or leave both blank.",
});

export const alertEmailInput = z.string().trim().toLowerCase().max(254).pipe(z.email());
export const alertKeyInput = z.string().regex(/^[A-Za-z0-9_-]{43}$/u);
export type AlertPreferences = z.infer<typeof alertPreferencesInput>;
export type AlertLinkPurpose = "confirm" | "stop" | "expected";

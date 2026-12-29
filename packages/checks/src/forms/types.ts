import { z } from "zod";
import { domainInput } from "../domain-check";

export const markedMessage = "This is an automatic Mettles test. Please ignore it.";
export const formPageInput = domainInput.extend({ url: z.string().min(1).max(2048) });
export const formSubmitInput = formPageInput.extend({
  index: z.number().int().min(0).max(19),
  fingerprint: z.string().regex(/^[a-f0-9]{64}$/u),
  address: z.email(),
  key: z.string().regex(/^[a-f0-9]{32}$/u),
});

export type FormPageInput = z.infer<typeof formPageInput>;
export type FormSubmitInput = z.infer<typeof formSubmitInput>;
export type FormEncoding = "urlencoded" | "multipart";
export type FormField = { name: string; label: string; kind: "hidden" | "name" | "email" | "phone" | "message" | "value"; value: string };
export type FormChoice = {
  index: number;
  label: string;
  reason?: string;
  fingerprint?: string;
  fields: Array<{ label: string; kind: FormField["kind"]; value: string }>;
};
export type FormPageResult = { state: "read"; forms: FormChoice[] } | { state: "unavailable"; reason: string };
export type FormSubmitResult = { state: "accepted"; status: number } | { state: "rejected" | "unavailable"; reason: string };

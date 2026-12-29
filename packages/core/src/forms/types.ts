import { z } from "zod";

export const formAddressInput = z.string().trim().max(2048).pipe(z.url({ protocol: /^https?$/u }))
  .refine(value => {
    const url = new URL(value);
    return !url.username && !url.password && !url.hash && (!url.port || url.port === "80" || url.port === "443");
  }, "Enter a web address with no credentials or fragment.");

export const dailyFormTime = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/u);

export const formSettingsInput = z.object({
  url: formAddressInput, name: z.string().trim().min(1).max(100).regex(/^[^\p{Cc}\p{Zl}\p{Zp}]+$/u),
  time: dailyFormTime, index: z.coerce.number().int().min(0).max(19),
});

export type TestStatus = "sending" | "waiting" | "arrived" | "missed" | "unavailable";

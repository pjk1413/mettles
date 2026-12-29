import { z } from "zod";

const frequency = z.enum(["hourly", "daily", "weekly", "monthly"]);

export const jobInput = z.object({
  name: z.string().trim().min(1).max(100).regex(/^[^\p{Cc}\p{Zl}\p{Zp}]+$/u),
  siteId: z.union([z.literal(""), z.uuid()]),
  frequency,
  time: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/u),
  weekday: z.coerce.number().int().min(0).max(6),
  monthDay: z.coerce.number().int().min(1).max(31),
  grace: z.coerce.number().pipe(z.union([z.literal(5), z.literal(30), z.literal(120)])),
});

export type JobInput = z.infer<typeof jobInput>;
export type JobSchedule = Pick<JobInput, "frequency" | "time" | "weekday" | "monthDay">;
export const pingKey = z.string().regex(/^[A-Za-z0-9_-]{43}$/u);

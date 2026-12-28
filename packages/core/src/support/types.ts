import { z } from "zod";

export const messageLength = 5000;
export const supportInput = z.object({
  email: z.email().max(254),
  message: z.string().max(messageLength).trim().min(1),
});

export type SupportInput = z.infer<typeof supportInput>;

import { z } from "zod";

export const sitesRange = z.enum(["1-5", "6-20", "21-50", "6-50", "51+"]);
export const joinInput = z.object({ email: z.email().max(254).transform((value) => value.toLowerCase()), sites: sitesRange.optional() });
export type JoinInput = z.infer<typeof joinInput>;

import { z } from "zod";

/**
 * What a check may say. "unknown" means we could not check: a timeout, a refusal or a server error on the way.
 * It is never shown as a problem and never as a pass. "not_checked" means we need something first, like a DKIM selector.
 */
export const status = z.enum(["pass", "problem", "advice", "unknown", "not_checked"]);
export type Status = z.infer<typeof status>;

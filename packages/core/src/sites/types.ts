import { z } from "zod";

export const maxSiteLines = 50;
export const siteBatchInput = z.string().max(maxSiteLines * 512);
export const removeSitesInput = z.array(z.uuid()).min(1).max(maxSiteLines);

export type SiteLine =
  | { value: string; domain: string; status: "ready" | "saved" | "repeated" }
  | { value: string; status: "invalid"; reason: string; suggestion?: string };

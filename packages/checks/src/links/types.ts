import { z } from "zod";
import type { Status } from "../types";

export const linksInput = z.strictObject({
  url: z.string().min(1).max(2048),
  skip: z.array(z.string().max(2048)).max(200).optional(),
});

export type LinksInput = z.infer<typeof linksInput>;
export type LinkStatus = Extract<Status, "pass" | "problem" | "unknown">;
export type LinkTarget = { url: string; text: string; refused: boolean };
export type LinkFinding = {
  url: string;
  text: string;
  status: LinkStatus;
  code: string;
  statusCode: number | null;
  finalUrl: string | null;
  finalDomain: string | null;
};
export type LinksResult = {
  pageUrl: string | null;
  pageTitle?: string | null;
  status: LinkStatus;
  code: string;
  problems: number;
  limited: boolean;
  links: LinkFinding[];
};

import { z } from "zod";
import type { CheckPayloads, CheckTool } from "../types";

export const tools = ["mail", "domain", "links", "security"] as const;
export const toolSchema = z.enum(tools);
export type ResultTool = z.infer<typeof toolSchema>;
export type PartStatus = "waiting" | "running" | "done";

export type CheckValue = { [T in CheckTool]: { tool: T; data: CheckPayloads[T] } }[CheckTool];
export type PartValue = CheckValue | { tool: "unavailable" };
export type ResultPart = { tool: ResultTool; status: PartStatus; selector: string | null; value: PartValue | null };
export type ResultView = { domain: string; createdAt: Date; parts: ResultPart[] };
export type ResultLookup = { state: "missing" | "expired" } | { state: "ready"; result: ResultView };
export type StartResult = { state: "started"; key: string } | { state: "off" } | { state: "limited"; retrySeconds: number };

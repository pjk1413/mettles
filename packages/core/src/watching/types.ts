import type { HeaderFinding } from "@mettles/checks/security";
import type { ExpectedLink, LinkProblem } from "../link-pages/types";

export type MonitorKind = "records" | "web" | "certificate" | "links" | "link-summary" | "security";
export type MonitorState = "known" | "unknown" | "pending" | "problem";
export type Signal = "mx" | "ns" | "spf" | "dmarc" | "dkim" | "a" | "aaaa" | "cname" | "txt"
  | "redirects" | "availability" | "certificate" | "links" | "security";
export type Urgency = "now" | "this_week";

export type Reading =
  | { type: "records"; values: string[]; problem?: string }
  | { type: "redirect"; host: string; path: string; hops: number; protocol?: string }
  | { type: "availability"; available: boolean; code: string; status: number | null }
  | { type: "security"; headers: HeaderFinding[] }
  | { type: "links"; problems: LinkProblem[]; checked: number; expectedLink?: ExpectedLink }
  | { type: "certificate"; validFrom: string; validTo: string; problem: string | null };

export type Readings = Partial<Record<Signal, Reading | null>>;
export type Milestone = 30 | 14 | 7 | 1;
export type ChangeKind = "opened" | "fixed" | "expected" | "undone" | "reminder" | "renewed";

import type { LinkFinding } from "@mettles/checks/links";

export type LinkProblemKind = "link_missing_page" | "link_missing_file" | "new_destination";
export type LinkProblem = {
  pageId: string;
  pageUrl: string;
  linkId: string;
  url: string;
  text: string;
  kind: LinkProblemKind;
  statusCode: number | null;
  before: string | null;
  after: string | null;
};
export type LinkCondition = {
  kind: LinkProblemKind;
  destination: string | null;
  url?: string | null;
  statusCode?: number | null;
};
export type ExpectedLink = {
  pageId: string;
  linkId: string;
  baselineDomain: string | null;
  baselineUrl: string | null;
  condition: LinkCondition;
};
export type LinkEntry = {
  finding: LinkFinding;
  baselineDomain: string | null;
  baselineUrl: string | null;
  accepted: LinkCondition | null;
  candidate: LinkCondition | null;
  candidateAt: Date | null;
  confirmed: LinkCondition | null;
  confirmedAt: Date | null;
};

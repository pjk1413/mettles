import type { LinkFinding, LinksResult } from "@mettles/checks/links";
import { checkLinkPage } from "../providers";
import { discardLinkCandidates, pageFor, pageResults, replaceResults, setPageState, type SavedLinkPage } from "./repo";
import { linkDigest, normalizedHost } from "./service";
import type { LinkCondition, LinkEntry } from "./types";

const minute = 60_000;
const confirmationMs = 10 * minute;
type PageRead = { page: SavedLinkPage; answer: LinksResult | null };

export async function readLinks(workspaceId: string, siteId: string, pageId: string, domain: string): Promise<PageRead | null> {
  const page = await pageFor(workspaceId, siteId, pageId);
  if (!page) return null;
  try {
    const answer = await checkLinkPage(page.url, page.skip);
    const good = answer.pageUrl && normalizedHost(new URL(answer.pageUrl).hostname) === normalizedHost(domain) &&
      (answer.code === "links_checked" || answer.code === "links_empty");
    return { page, answer: good ? answer : null };
  } catch {
    return { page, answer: null };
  }
}

function newCondition(finding: LinkFinding, entry: LinkEntry): LinkCondition | null {
  if (finding.status === "problem") {
    return { kind: finding.code === "link_missing_file" ? "link_missing_file" : "link_missing_page", destination: null, statusCode: finding.statusCode };
  }
  if (finding.status === "pass" && entry.baselineDomain && finding.finalDomain && finding.finalDomain !== entry.baselineDomain) {
    return { kind: "new_destination", destination: finding.finalDomain, url: finding.finalUrl };
  }
  return null;
}

function sameCondition(left: LinkCondition | null, right: LinkCondition | null) {
  return left?.kind === right?.kind && left?.destination === right?.destination;
}

function interpret(finding: LinkFinding, former: LinkEntry | undefined, at: Date): LinkEntry {
  const entry: LinkEntry = {
    baselineDomain: null, baselineUrl: null, accepted: null, candidate: null,
    candidateAt: null, confirmed: null, confirmedAt: null, ...former, finding,
  };
  if (finding.status === "unknown") return { ...entry, candidate: null, candidateAt: null };
  const condition = newCondition(finding, entry);
  if (!condition || sameCondition(condition, entry.accepted)) {
    return {
      ...entry, candidate: null, candidateAt: null, confirmed: null, confirmedAt: null,
      accepted: condition ? entry.accepted : null,
      baselineDomain: finding.status === "pass" ? finding.finalDomain : entry.baselineDomain,
      baselineUrl: finding.status === "pass" ? finding.finalUrl : entry.baselineUrl,
    };
  }
  if (sameCondition(condition, entry.confirmed)) return { ...entry, candidate: null, candidateAt: null };
  if (!entry.candidateAt || !sameCondition(condition, entry.candidate)) return { ...entry, candidate: condition, candidateAt: at };
  if (at.getTime() - entry.candidateAt.getTime() < confirmationMs) return entry;
  return { ...entry, accepted: null, candidate: null, candidateAt: null, confirmed: condition, confirmedAt: at };
}

export async function saveLinks(read: PageRead, at: Date) {
  const { page, answer } = read;
  const { workspaceId, id: pageId } = page;
  if (!answer) {
    await setPageState(workspaceId, pageId, { failedAt: at });
    await discardLinkCandidates(workspaceId, pageId);
    return { state: "unknown" as const, retryAt: new Date(at.getTime() + 60 * minute) };
  }
  const earlier = new Map((await pageResults(workspaceId, pageId)).map(row => [row.urlDigest, row]));
  let retryAt: Date | null = null;
  const rows = answer.links.map(reading => {
    const finding = { ...reading, text: reading.text.replaceAll("\u0000", "�") };
    const urlDigest = linkDigest(finding.url);
    const prior = earlier.get(urlDigest);
    const result = interpret(finding, prior, at);
    if (result.candidateAt) {
      const candidate = new Date(result.candidateAt.getTime() + confirmationMs);
      if (!retryAt || candidate < retryAt) retryAt = candidate;
    }
    return { ...result, workspaceId, pageId, urlDigest };
  });
  await replaceResults(workspaceId, pageId, rows);
  await setPageState(workspaceId, pageId, { lastCheckedAt: at, pageTitle: answer.pageTitle?.replaceAll("\u0000", "�") ?? null, failedAt: null });
  return { state: retryAt ? "pending" as const : rows.some(row => row.finding.status === "unknown") ? "unknown" as const : "known" as const, retryAt };
}

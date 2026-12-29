import { createHash } from "node:crypto";
import { addWithinLimit, PlanLimitError, workspacePlan, workspaceUsage } from "../billing";
import { now } from "../providers";
import { inWorkspaceTransaction } from "../workspaces";
import { insertPage, pageFor, pageResults, pagesForSite, savedPage, siteForLinks } from "./repo";

export function linkDigest(url: string) {
  return createHash("sha256").update(url).digest("base64url");
}

export const normalizedHost = (host: string) => host.toLowerCase().replace(/^www\./u, "");

function webAddress(raw: string, base?: string) {
  try {
    if (raw.includes("\\") || /\s/u.test(raw) || [...raw].some(character => character.charCodeAt(0) < 32)) return null;
    const parsed = new URL(raw, base);
    if (!["https:", "http:"].includes(parsed.protocol) || parsed.username || parsed.password || parsed.port) return null;
    parsed.hash = "";
    return parsed.href.length <= 2048 ? parsed : null;
  } catch {
    return null;
  }
}

function pageAddress(domain: string, input: string) {
  const raw = input.trim();
  if (!raw) return null;
  const value = raw.startsWith("/") ? raw : /^https?:\/\//iu.test(raw) ? raw : `https://${raw}`;
  const parsed = webAddress(value, `https://${domain}/`);
  return parsed && normalizedHost(parsed.hostname) === normalizedHost(domain) ? parsed.href : null;
}

export async function addLinkPage(workspaceId: string, domain: string, input: string, excluded: string) {
  const url = pageAddress(domain, input);
  if (!url) return { state: "invalid" as const };
  const skip = excluded.split(/\r?\n/u).map(value => value.trim()).filter(Boolean).map(value => webAddress(value, url)?.href ?? null);
  if (skip.length > 200 || skip.includes(null)) return { state: "skip" as const };
  try {
    return await inWorkspaceTransaction(workspaceId, async () => {
      const site = await siteForLinks(workspaceId, domain);
      if (!site) return { state: "missing" as const };
      const urlDigest = linkDigest(url);
      const existing = await savedPage(workspaceId, site.id, urlDigest);
      if (existing) return { state: "existing" as const, page: existing };
      const page = await addWithinLimit(workspaceId, "pages", async id => (await workspaceUsage(id)).pages, id =>
        insertPage({ workspaceId: id, siteId: site.id, url, urlDigest, skip: [...new Set(skip as string[])] }, now()),
      );
      return { state: "added" as const, page };
    });
  } catch (error) {
    if (error instanceof PlanLimitError) return { state: "limit" as const };
    throw error;
  }
}

export async function linkPageView(workspaceId: string, domain: string, id?: string) {
  const site = await siteForLinks(workspaceId, domain);
  if (!site) return null;
  const pages = await pagesForSite(workspaceId, site.id);
  const selected = id ? await pageFor(workspaceId, site.id, id) : pages[0];
  if (id && !selected) return null;
  const results = selected ? await pageResults(workspaceId, selected.id) : [];
  const [usage, plan] = await Promise.all([workspaceUsage(workspaceId), workspacePlan(workspaceId)]);
  return { site, pages, selected, results, usage, plan };
}

export type LinkPageView = NonNullable<Awaited<ReturnType<typeof linkPageView>>>;

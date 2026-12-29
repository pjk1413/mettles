import { parseDomain } from "@mettles/checks";
import { addWithinLimit, PlanLimitError, plans, workspacePlan, workspaceUsage } from "../billing";
import { now } from "../providers";
import { addSiteMonitors } from "../watching";
import { inWorkspaceTransaction } from "../workspaces";
import { deleteSites, insertSites, workspaceSites } from "./repo";
import { maxSiteLines, type SiteLine } from "./types";

export function listSites(workspaceId: string) {
  return workspaceSites(workspaceId);
}

function explainInvalid(value: string, reason: "empty" | "no_ending" | "not_a_domain"): SiteLine {
  const hasSpace = /\s/u.test(value);
  const candidate = /^[a-z0-9.\s-]+$/iu.test(value) ? value.replace(/\s/gu, "") : "";
  const suggested = candidate && parseDomain(candidate.includes(".") ? candidate : `${candidate}.example`);
  return {
    value, status: "invalid",
    reason: hasSpace ? "This has a space in it." : reason === "no_ending" ? "Include the ending." : "Enter a domain such as harborlight.example.",
    suggestion: suggested && suggested.ok ? suggested.domain : undefined,
  };
}

export async function previewSites(workspaceId: string, raw: string) {
  const values = raw.split(/\r\n?|\n/u).map(value => value.trim()).filter(Boolean);
  const current = await workspaceSites(workspaceId);
  const saved = new Set(current.map(site => site.domain));
  const seen = new Set<string>();
  const lines: SiteLine[] = values.slice(0, maxSiteLines).map(value => {
    const parsed = parseDomain(value);
    if (!parsed.ok) return explainInvalid(value, parsed.reason);
    const { domain } = parsed;
    const status = saved.has(domain) ? "saved" : seen.has(domain) ? "repeated" : "ready";
    seen.add(domain);
    return { value, domain, status };
  });
  const plan = await workspacePlan(workspaceId);
  return { lines, tooMany: values.length > maxSiteLines, room: Math.max(0, plans[plan].limits.sites - current.length) };
}

export function addSites(workspaceId: string, raw: string) {
  return inWorkspaceTransaction(workspaceId, async () => {
    const preview = await previewSites(workspaceId, raw);
    const ready = preview.lines.flatMap(line => line.status === "ready" ? [line.domain] : []);
    if (!ready.length || preview.tooMany || ready.length > preview.room) return { added: 0, preview };
    try {
      await addWithinLimit(workspaceId, "sites",
        async id => (await workspaceUsage(id)).sites, async id => {
          const added = await insertSites(id, ready);
          await addSiteMonitors(id, added.map(site => site.id), now());
        }, ready.length);
    } catch (error) {
      if (!(error instanceof PlanLimitError)) throw error;
      return { added: 0, preview: await previewSites(workspaceId, raw) };
    }
    return { added: ready.length, preview };
  });
}

export class SiteNotFound extends Error {
  constructor() { super("The site was not found."); }
}

export function removeSites(workspaceId: string, requested: string[]) {
  const ids = [...new Set(requested)];
  return inWorkspaceTransaction(workspaceId, async () => {
    const count = await deleteSites(workspaceId, ids);
    if (count !== ids.length) throw new SiteNotFound();
    return count;
  });
}

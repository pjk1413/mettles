import { posix } from "node:path";
import { getDomain } from "tldts";
import { networkLimits, type Network, type NetResult, type RequestOptions, type WebResponse } from "../net";
import { within } from "../net/limits";
import { safeReadPath } from "../net/read-path";
import { extractTargets } from "./targets";
import type { LinkFinding, LinkStatus, LinksInput, LinksResult, LinkTarget } from "./types";

export { linksInput, type LinkFinding, type LinksInput, type LinksResult } from "./types";

const denied = new Set([401, 403, 429, 999]);
const pageExtensions = new Set([".html", ".htm", ".php", ".asp", ".aspx", ".jsp", ".cfm"]);
const isServerError = (status: number) => status >= 500 && status < 600;
const answered = (status: number) => status >= 200 && status < 400;

const hostSlots = new Map<string, Promise<void>[]>();

function schedule<T>(host: string, open: () => Promise<T>): Promise<T> {
  const slots = hostSlots.get(host) ?? [];
  const after = slots.length >= 2 ? slots.shift()! : Promise.resolve();
  const request = after.then(open);
  const done = request.then(() => {}, () => {});
  slots.push(done);
  hostSlots.set(host, slots);
  void done.then(() => {
    const index = slots.indexOf(done);
    if (index >= 0) slots.splice(index, 1);
    if (!slots.length) hostSlots.delete(host);
  });
  return request;
}

function finding(
  target: LinkTarget, status: LinkStatus, code: string, response?: WebResponse,
): LinkFinding {
  return {
    url: target.url, text: target.text, status, code,
    statusCode: response?.status ?? null, finalUrl: response?.url ?? null,
    finalDomain: response ? getDomain(response.url, { allowPrivateDomains: true }) : null,
  };
}

function missing(target: LinkTarget, response?: WebResponse): LinkFinding {
  const extension = posix.extname(new URL(target.url).pathname).toLowerCase();
  return finding(target, "problem", extension && !pageExtensions.has(extension) ? "link_missing_file" : "link_missing_page", response);
}

function summarize(target: LinkTarget, answer: NetResult<WebResponse>): LinkFinding {
  if (!answer.ok) {
    if (answer.reason === "no_address") return missing(target);
    if (answer.reason === "timeout") return finding(target, "unknown", "link_timeout");
    if (answer.reason === "refused" || answer.reason === "skipped") return finding(target, "unknown", "link_refused");
    return finding(target, "unknown", "link_unavailable");
  }
  const response = answer.value;
  if (answered(response.status)) return finding(target, "pass", "link_works", response);
  if (response.status === 404 || response.status === 410 || isServerError(response.status)) return missing(target, response);
  return finding(target, "unknown", denied.has(response.status) ? "link_turned_away" : "link_unavailable", response);
}

async function checkTarget(target: LinkTarget, network: Network, options: RequestOptions): Promise<LinkFinding> {
  if (target.refused) return finding(target, "unknown", "link_refused");
  const head = await network.request(target.url, { ...options, method: "HEAD" });
  if (head.ok && (answered(head.value.status) || denied.has(head.value.status))) return summarize(target, head);
  if (!head.ok && ["no_address", "refused", "skipped", "timeout"].includes(head.reason)) return summarize(target, head);
  let get = await network.request(target.url, { ...options, method: "GET", headersOnly: true });
  if (get.ok && isServerError(get.value.status) && (!head.ok || !isServerError(head.value.status))) {
    get = await network.request(target.url, { ...options, method: "GET", headersOnly: true });
  }
  return summarize(target, get);
}

export function checkLinks(input: LinksInput, network: Network, parent?: AbortSignal): Promise<LinksResult> {
  return within(parent, networkLimits.checkMs, async signal => {
    const page = await network.request(input.url, { signal, allowUrl: safeReadPath, schedule });
    const empty = (status: LinkStatus, code: string, pageUrl: string | null): LinksResult =>
      ({ pageUrl, status, code, problems: 0, limited: false, links: [] });
    if (!page.ok) return empty("unknown", page.reason === "body_limit" ? "links_page_too_large" : "links_page_unavailable", null);
    const { url, headers, body, status } = page.value;
    if (!answered(status)) return empty("unknown", "links_page_unavailable", url);
    const contentType = headers["content-type"]?.split(";")[0]?.toLowerCase().trim();
    if (contentType !== "text/html" && contentType !== "application/xhtml+xml") return empty("unknown", "links_not_html", url);
    let extracted: ReturnType<typeof extractTargets>;
    try {
      extracted = extractTargets(body.toString("utf8"), url, input.skip ?? []);
    } catch {
      return empty("unknown", "links_page_unreadable", url);
    }
    const { targets, pageTitle, limited, allowed } = extracted;
    if (!targets.length) return { ...empty("pass", "links_empty", url), pageTitle };
    const options = { signal, allowUrl: allowed, schedule };
    const links: LinkFinding[] = [];
    let next = 0;
    async function worker() {
      while (next < targets.length) {
        const index = next++;
        links[index] = await checkTarget(targets[index]!, network, options);
      }
    }
    await Promise.all(Array.from({ length: Math.min(10, targets.length) }, worker));
    const problems = links.filter(link => link.status === "problem").length;
    return {
      pageUrl: url, pageTitle,
      status: problems ? "problem" : links.some(link => link.status === "unknown") ? "unknown" : "pass",
      code: "links_checked", problems, limited, links,
    };
  });
}

import { parse } from "node-html-parser";
import { safeReadPath } from "../net/read-path";
import type { LinkTarget } from "./types";

const linkLimit = 200;
function absolute(value: string, base: string): URL | undefined {
  try {
    const url = new URL(value, base);
    if (url.protocol !== "http:" && url.protocol !== "https:") return undefined;
    url.hash = "";
    return url;
  } catch {
    return undefined;
  }
}

export function extractTargets(html: string, page: string, skip: string[]) {
  const document = parse(html);
  const declaredBase = document.querySelector("base[href]")?.getAttribute("href");
  const base = (declaredBase ? absolute(declaredBase, page)?.href : undefined) ?? page;
  const excluded = new Set(skip.map(url => absolute(url, base)?.href));
  const allowed = (url: URL) => safeReadPath(url) && !excluded.has(url.href);
  const pageTitle = document.querySelector("title")?.text.trim().slice(0, 250) || null;
  const unique = new Map<string, LinkTarget>();
  for (const anchor of document.querySelectorAll("a[href]")) {
    const value = anchor.getAttribute("href")?.trim();
    if (!value || value.startsWith("#")) continue;
    const url = absolute(value, base);
    if (!url || !allowed(url)) continue;
    const refused = !!url.username || !!url.password || /^(?:https?:)?\/{2,}[^/?#]*@/i.test(value) || value.includes("\\");
    url.username = "";
    url.password = "";
    const href = url.href;
    if (unique.has(href)) continue;
    if (unique.size === linkLimit) return { targets: [...unique.values()], pageTitle, limited: true, allowed };
    const text = anchor.text.replace(/\s+/g, " ").trim().slice(0, 250).replace(/[\uD800-\uDBFF]$/, "");
    unique.set(href, { url: href, text, refused });
  }
  return { targets: [...unique.values()], pageTitle, limited: false, allowed };
}

import type { HeaderFinding } from "@mettles/checks/security";
import type { Reading } from "./types";

type SecurityReading = Extract<Reading, { type: "security" }>;
type HeaderPair = { before: HeaderFinding; after: HeaderFinding };

function frameSources(header: HeaderFinding): string[] {
  const text = header.value?.trim() ?? "";
  if (header.source === "x-frame-options") return text.toLowerCase() === "deny" ? [] : ["'self'"];
  const sources = text.split(/\s+/u).slice(1);
  return sources.filter(source => source.toLowerCase() !== "'none'");
}

function siteSource(source: string) {
  const parts = /^(?:(https?):\/\/)?(\*|(?:\*\.)?[a-z0-9.-]+)(?::(\*|[0-9]+))?(\/.*)?$/iu.exec(source);
  if (!parts) return null;
  const [, scheme = "https", host, explicitPort, path = "/"] = parts;
  const protocol = scheme.toLowerCase();
  return { protocol, host: host!.toLowerCase(), port: explicitPort ?? "default", path };
}

function schemeCovers(saved: string, current: string) {
  return saved === current || (saved === "http" && current === "https");
}

function covers(saved: string, current: string) {
  if (saved === "*" || saved === current) return true;
  if (current === "*") return false;
  if (saved.toLowerCase() === "'self'" && current.toLowerCase() === "'self'") return true;
  const oldSite = siteSource(saved);
  const newSite = siteSource(current);
  const newScheme = newSite?.protocol ?? (current.toLowerCase() === "'self'" ? "https" : current.toLowerCase().slice(0, -1));
  if (/^https?:$/iu.test(saved)) return schemeCovers(saved.toLowerCase().slice(0, -1), newScheme);
  if (!oldSite || !newSite || !schemeCovers(oldSite.protocol, newSite.protocol)) return false;
  const hostMatches = oldSite.host === "*" || oldSite.host === newSite.host ||
    (oldSite.host.startsWith("*.") && newSite.host.endsWith(oldSite.host.slice(1)));
  const defaultPort = newSite.protocol === "https" ? "443" : "80";
  const portMatches = oldSite.port === "*" ||
    (oldSite.port === "default" ? newSite.port === "default" || newSite.port === defaultPort
      : oldSite.port === (newSite.port === "default" ? defaultPort : newSite.port));
  const pathMatches = oldSite.path === newSite.path || (oldSite.path.endsWith("/") && newSite.path.startsWith(oldSite.path));
  return hostMatches && portMatches && pathMatches;
}

function weakened(before: HeaderFinding, after: HeaderFinding) {
  if (!before.value) return false;
  if (!after.value) return true;
  if (before.name === "strict-transport-security" && before.maxAge !== null && before.maxAge !== undefined) {
    return after.maxAge === null || after.maxAge === undefined || after.maxAge < before.maxAge;
  }
  if (before.name === "frame-protection") {
    const allowed = frameSources(before);
    return frameSources(after).some(source => !allowed.some(saved => covers(saved, source)));
  }
  return false;
}

export function securityLosses(prior: Reading | null, current: Reading | null): HeaderPair[] {
  if (prior?.type !== "security" || current?.type !== "security") return [];
  return current.headers.flatMap(after => {
    const before = prior.headers.find(header => header.name === after.name);
    return before && weakened(before, after) ? [{ before, after }] : [];
  });
}

export function securityBaseline(prior: SecurityReading, current: SecurityReading): SecurityReading {
  const losses = new Map(securityLosses(prior, current).map(pair => [pair.before.name, pair.before]));
  return { type: "security", headers: current.headers.map(header => losses.get(header.name) ?? header) };
}

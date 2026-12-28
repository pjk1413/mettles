import { isIP } from "node:net";
import { dnsName } from "./records";

type All = "+" | "-" | "~" | "?";

type Term = {
  name: string;
  value: string;
  counts: boolean;
  next?: string;
  all?: All;
  positive?: boolean;
};

const macro = /%(?:[%_-]|\{[slodiphv][0-9]*r?[.\-+,/_=]*\})/gi;

function domainSpec(value: string): boolean {
  const literal = value.replace(macro, "x");
  return dnsName(literal) || (literal !== value && /^[a-z0-9._-]+$/i.test(literal));
}

function cidr(text: string, max: number): boolean {
  return /^(?:0|[1-9][0-9]{0,2})$/.test(text) && Number(text) <= max;
}

function addressMechanism(name: string, args: string): boolean {
  const parts = /^:([^/]+)(?:\/(.*))?$/.exec(args);
  if (!parts?.[1]) return false;
  const prefix = name === "ip4" ? 4 : 6;
  return isIP(parts[1]) === prefix && (parts[2] === undefined || cidr(parts[2], prefix === 4 ? 32 : 128));
}

function aOrMx(args: string): boolean {
  const literal = args.replace(macro, "x");
  const match = /^(?::([^/]+))?(?:\/([0-9]+))?(?:\/\/([0-9]+))?$/.exec(literal);
  if (!match) return false;
  const [, domain, v4, v6] = match;
  const validDomain = !domain || dnsName(domain) || (literal !== args && /^[a-z0-9._-]+$/i.test(domain));
  return validDomain && (v4 === undefined || cidr(v4, 32)) && (v6 === undefined || cidr(v6, 128));
}

function mechanism(value: string): Term | undefined {
  const match = /^([+?~-]?)([a-z][a-z0-9]*)(.*)$/i.exec(value);
  if (!match) return undefined;
  const [, qualifier = "", rawName = "", args = ""] = match;
  const name = rawName.toLowerCase();
  if (name === "all") return args ? undefined : { name, value, counts: false, all: (qualifier || "+") as All };
  if (name === "ip4" || name === "ip6") return addressMechanism(name, args) ? { name, value, counts: false } : undefined;
  if (name === "a" || name === "mx") return aOrMx(args) ? { name, value, counts: true } : undefined;
  if (name === "ptr" && !args) return { name, value, counts: true };
  if (!["include", "ptr", "exists"].includes(name) || !args.startsWith(":") || !domainSpec(args.slice(1))) return undefined;
  return { name, value, counts: true, next: name === "include" ? args.slice(1) : undefined, positive: qualifier === "" || qualifier === "+" };
}

export function parseSpf(text: string): Term[] | undefined {
  const [version, ...values] = text.trimEnd().split(/ +/);
  if (version?.toLowerCase() !== "v=spf1") return undefined;
  const terms: Term[] = [];
  const known = new Set<string>();
  for (const value of values) {
    const modifier = /^([a-z][a-z0-9_.-]*)=(.*)$/i.exec(value);
    if (modifier) {
      const [, key = "", argument = ""] = modifier;
      const name = key.toLowerCase();
      if (name === "redirect" || name === "exp") {
        if (known.has(name) || !domainSpec(argument)) return undefined;
        known.add(name);
      } else if (argument.replace(macro, "").includes("%")) {
        return undefined;
      }
      terms.push({ name, value, counts: name === "redirect", next: name === "redirect" ? argument : undefined });
      continue;
    }
    const term = mechanism(value);
    if (!term) return undefined;
    terms.push(term);
  }
  return terms;
}

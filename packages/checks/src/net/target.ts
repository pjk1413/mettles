import ipaddr from "ipaddr.js";
import { parseDomain } from "../domain";
import { NetworkError } from "./limits";

const globalV6 = ipaddr.IPv6.parse("2000::");
const internalSuffixes = [".localhost", ".local", ".internal", ".home.arpa", ".invalid", ".test"];

export function targetName(input: string, fake: boolean): string {
  const name = input.toLowerCase().replace(/\.$/, "");
  if (name.length > 253 || !name.includes(".") || name.split(".").some(label => !/^(?!-)[a-z0-9_-]{1,63}(?<!-)$/.test(label))) {
    throw new NetworkError("refused");
  }
  const fixture = name.endsWith(".example");
  if (fake !== fixture || internalSuffixes.some(suffix => name.endsWith(suffix))) throw new NetworkError("refused");
  return name;
}

function hasInvalidUrlCharacters(input: string): boolean {
  for (let index = 0; index < input.length; index++) {
    const code = input.charCodeAt(index);
    if (code <= 32 || code === 92 || code === 127) return true;
  }
  return false;
}

export function webUrl(input: string, fake: boolean): URL {
  if (!/^https?:\/\/[^/?#]+/i.test(input) || hasInvalidUrlCharacters(input)) throw new NetworkError("refused");
  const authority = /^https?:\/\/([^/?#]+)/i.exec(input)?.[1];
  if (authority?.includes("@")) throw new NetworkError("refused");
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    throw new NetworkError("refused");
  }
  if ((url.port && url.port !== "80" && url.port !== "443") || !parseDomain(url.hostname).ok) throw new NetworkError("refused");
  targetName(url.hostname, fake);
  url.hash = "";
  return url;
}

export function redirectUrl(location: string, previous: URL, fake: boolean): URL {
  if (hasInvalidUrlCharacters(location)) throw new NetworkError("refused");
  if (/^(?:https?:)?\/{2,}[^/?#]*@/i.test(location)) throw new NetworkError("refused");
  let next: URL;
  try {
    next = new URL(location, previous);
  } catch {
    throw new NetworkError("refused");
  }
  return webUrl(next.href, fake);
}

export function isPublicAddress(address: string): boolean {
  if (!ipaddr.isValid(address)) return false;
  const parsed = ipaddr.process(address);
  return parsed.range() === "unicast" && (!(parsed instanceof ipaddr.IPv6) || parsed.match(globalV6, 3));
}

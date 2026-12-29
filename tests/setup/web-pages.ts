import { readdirSync } from "node:fs";
import { join } from "node:path";

export function webPages(directory = "apps/web/app", parts: string[] = []): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    if (entry.isDirectory()) return webPages(join(directory, entry.name), /^\(.+\)$/u.test(entry.name) ? parts : [...parts, entry.name]);
    return /^page\.[jt]sx?$/u.test(entry.name) ? [`/${parts.join("/")}`] : [];
  });
}

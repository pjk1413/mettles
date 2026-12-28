import type { Status } from "../types";
import type { MailFinding, MailKind, MailPart } from "./types";

export function tags(text: string): { tags: Map<string, string>; parts: MailPart[] } | undefined {
  const fields = new Map<string, string>();
  const parts: MailPart[] = [];
  const segments = text.split(";");
  if (segments.at(-1)?.trim() === "") segments.pop();
  for (const segment of segments) {
    const match = /^([a-z][a-z0-9_]*) *= *(.*)$/i.exec(segment.trim());
    if (!match) return undefined;
    const [, tag = "", value = ""] = match;
    const code = tag.toLowerCase();
    if (fields.has(code)) return undefined;
    fields.set(code, value);
    parts.push({ code, value: segment.trim() });
  }
  return { tags: fields, parts };
}

export function finding(
  kind: MailKind, status: Status, code: string, fields: Partial<Omit<MailFinding, "kind" | "status" | "code">> = {},
): MailFinding {
  return { kind, status, code, raw: [], parts: [], ...fields };
}

export function dnsName(text: string): boolean {
  const value = text.replace(/\.$/, "");
  const labels = value.split(".");
  return value.length <= 253 && labels.length > 1 && !/^\d+$/.test(labels.at(-1)!) &&
    labels.every(label => /^(?!-)[a-z0-9_-]{1,63}(?<!-)$/i.test(label));
}

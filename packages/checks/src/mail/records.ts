import type { Answer } from "dns-packet";
import { answersForName } from "../net/answers";
import type { Status } from "../types";
import type { MailFinding, MailKind, MailPart } from "./types";

const txtLimit = 16_384;
type TxtRecord = { text: string; valid: boolean };

export function txtRecords(name: string, answers: Answer[]): TxtRecord[] {
  return answersForName(name, answers).flatMap(answer => {
    if (answer.type !== "TXT") return [];
    const data = Array.isArray(answer.data) ? answer.data : [answer.data];
    const chunks = data.map(part => typeof part === "string" ? Buffer.from(part) : part);
    const size = chunks.reduce((bytes, part) => bytes + part.length, 0);
    const text = Buffer.concat(chunks, Math.min(size, txtLimit)).toString("utf8");
    const printable = /^[ -~]*$/.test(text);
    return [{ text: printable ? text : text.replace(/[^ -~]/g, "�"), valid: size <= txtLimit && printable }];
  });
}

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

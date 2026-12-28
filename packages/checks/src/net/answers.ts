import type { Answer } from "dns-packet";

export function dnsOwner(name: string): string {
  return name.toLowerCase().replace(/\.$/, "");
}

/** Select records owned by the requested name or by a canonical name reached from it. */
export function answersForName(name: string, answers: Answer[]): Answer[] {
  const aliases = new Map<string, string[]>();
  for (const answer of answers) {
    if (answer.type !== "CNAME") continue;
    const owner = dnsOwner(answer.name);
    const target = dnsOwner(answer.data);
    const targets = aliases.get(owner);
    if (targets) targets.push(target);
    else aliases.set(owner, [target]);
  }
  const owners = new Set([dnsOwner(name)]);
  for (const owner of owners) {
    for (const target of aliases.get(owner) ?? []) owners.add(target);
  }
  return answers.filter(answer => owners.has(dnsOwner(answer.name)));
}

const txtLimit = 16_384;
type TxtRecord = { text: string; valid: boolean };

export function txtChunks(name: string, answers: Answer[]): Buffer[][] {
  return answersForName(name, answers).flatMap(answer => {
    if (answer.type !== "TXT") return [];
    const data = Array.isArray(answer.data) ? answer.data : [answer.data];
    return [data.map(part => typeof part === "string" ? Buffer.from(part) : part)];
  });
}

export function txtRecords(name: string, answers: Answer[]): TxtRecord[] {
  return txtChunks(name, answers).map(chunks => {
    const size = chunks.reduce((bytes, part) => bytes + part.length, 0);
    const text = Buffer.concat(chunks, Math.min(size, txtLimit)).toString("utf8");
    const printable = /^[ -~]*$/.test(text);
    return { text: printable ? text : text.replace(/[^ -~]/g, "�"), valid: size <= txtLimit && printable };
  });
}

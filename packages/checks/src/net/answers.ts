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

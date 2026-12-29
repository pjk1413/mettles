import { getDomain } from "tldts";
import { z } from "zod";
import { domainInput } from "../domain-check";
import type { Network } from "../net";
import { txtRecords } from "../net/answers";
import { safeReadPath } from "../net/read-path";

export const proofInput = domainInput.extend({ token: z.string().regex(/^[a-f0-9]{40}$/u) });
export type ProofResult = { state: "found"; method: "dns" | "file" } | { state: "missing" | "unknown" };
type MethodResult = ProofResult["state"];
type Input = z.infer<typeof proofInput>;

async function dnsProof(domain: string, root: string, token: string, network: Network, signal?: AbortSignal): Promise<MethodResult> {
  const labels = domain.split(".");
  const count = labels.length - root.split(".").length + 1;
  let unknown = false;
  for (let index = 0; index < count; index += 4) {
    signal?.throwIfAborted();
    const names = labels.slice(index, Math.min(count, index + 4))
      .map((_, offset) => `_mettles.${labels.slice(index + offset).join(".")}`);
    const answers = await Promise.all(names.map(async name => ({ name, answer: await network.dns(name, "TXT", signal) })));
    for (const { name, answer } of answers) {
      if (!answer.ok) {
        unknown = true;
      } else if (txtRecords(name, answer.value.answers).some(record => record.valid && record.text === `mettles-site=${token}`)) {
        return "found";
      }
    }
  }
  return unknown ? "unknown" : "missing";
}

async function fileProof(domain: string, root: string, token: string, network: Network, signal?: AbortSignal): Promise<MethodResult> {
  const result = await network.request(`https://${domain}/.well-known/mettles.txt`, {
    signal,
    allowUrl: url => {
      const host = url.hostname.replace(/\.$/u, "");
      const parent = domain.endsWith(`.${host}`);
      return url.protocol === "https:" && !parent && getDomain(host, { allowPrivateDomains: true }) === root && safeReadPath(url);
    },
  });
  if (!result.ok) return ["no_address", "skipped", "body_limit", "redirect_loop", "redirect_limit"].includes(result.reason) ? "missing" : "unknown";
  if (result.value.status === 429 || result.value.status >= 500) return "unknown";
  return result.value.status === 200 && result.value.body.toString("utf8").trim() === token ? "found" : "missing";
}

export async function checkProof({ domain, token }: Input, network: Network, signal?: AbortSignal): Promise<ProofResult> {
  const root = getDomain(domain, { allowPrivateDomains: true });
  if (!root) return { state: "unknown" };
  const [dns, file] = await Promise.all([dnsProof(domain, root, token, network, signal), fileProof(domain, root, token, network, signal)]);
  if (dns === "found") return { state: "found", method: "dns" };
  if (file === "found") return { state: "found", method: "file" };
  return { state: dns === "unknown" || file === "unknown" ? "unknown" : "missing" };
}

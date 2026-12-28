import { now } from "@mettles/base";
import type { CertificateData, DomainFinding } from "./types";
import type { Network } from "../net";

const dayMs = 86_400_000;

export async function checkCertificate(
  domain: string, network: Network, signal: AbortSignal,
): Promise<{ finding: DomainFinding; certificate: CertificateData | null }> {
  const answer = await network.certificate(`https://${domain}/`, signal);
  const unknown = { finding: { kind: "certificate", status: "unknown", code: "cert_unavailable" } as const, certificate: null };
  if (!answer.ok) return unknown;
  const { certificate: value, trusted, nameMatches } = answer.value;
  const from = new Date(value.valid_from);
  const to = new Date(value.valid_to);
  if (!Number.isFinite(from.getTime()) || !Number.isFinite(to.getTime())) return unknown;
  const checkedAt = now().getTime();
  const daysLeft = Math.ceil((to.getTime() - checkedAt) / dayMs);
  const issuer = value.issuer.CN;
  const certificate = {
    validFrom: from.toISOString(),
    validTo: to.toISOString(),
    issuer: (Array.isArray(issuer) ? issuer.join(", ") : issuer) || null,
    names: value.subjectaltname?.split(/, +/).flatMap(name => name.startsWith("DNS:") ? [name.slice(4)] : []) ?? [],
    daysLeft,
  };
  const finding = (status: DomainFinding["status"], code: string) => ({ finding: { kind: "certificate" as const, status, code }, certificate });
  if (!nameMatches) return finding("problem", "cert_wrong_name");
  if (to.getTime() <= checkedAt) return finding("problem", "cert_expired");
  if (!trusted || from.getTime() > checkedAt) return finding("problem", "cert_untrusted");
  if (daysLeft <= 14) return finding("problem", "cert_due");
  if (daysLeft <= 30) return finding("advice", "cert_soon");
  return finding("pass", "cert_valid");
}

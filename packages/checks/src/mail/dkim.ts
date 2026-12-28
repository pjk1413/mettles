import { txtRecords } from "../net/answers";
import { createPublicKey } from "node:crypto";
import { finding, tags } from "./records";
import type { Lookup, MailFinding } from "./types";

function base64(value: string): Buffer | undefined {
  const encoded = value.replace(/ /g, "");
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) return undefined;
  const bytes = Buffer.from(encoded, "base64");
  const standard = bytes.toString("base64");
  if (encoded === standard || encoded === standard.replace(/=+$/, "")) return bytes;
  return undefined;
}

function rsaBits(key: Buffer): number | undefined {
  for (const type of ["spki", "pkcs1"] as const) {
    try {
      const parsed = createPublicKey({ key, format: "der", type });
      if (parsed.asymmetricKeyType === "rsa") return parsed.asymmetricKeyDetails?.modulusLength;
    } catch {
      // Public keys may use either DER representation.
    }
  }
  return undefined;
}

export async function checkDkim(domain: string, selector: string | undefined, dns: Lookup): Promise<MailFinding> {
  if (!selector) return finding("dkim", "not_checked", "dkim_needs_selector");
  const name = `${selector.toLowerCase()}._domainkey.${domain}`;
  const answer = await dns(name, "TXT");
  if (!answer.ok) return finding("dkim", "unknown", "dkim_lookup_unknown");
  const records = txtRecords(name, answer.value.answers).filter(({ text }) => /^v *= *dkim1/i.test(text) || /(?:^|;) *p *=/i.test(text));
  const raw = records.map(record => record.text);
  if (records.length === 0) return finding("dkim", "problem", "dkim_missing");
  if (records.length > 1) return finding("dkim", "problem", "dkim_multiple", { raw });

  const record = records[0]!;
  const parsed = record.valid ? tags(record.text) : undefined;
  const details = { raw, parts: parsed?.parts ?? [] };
  const version = parsed?.tags.get("v");
  const material = parsed?.tags.get("p");
  if (!parsed || material === undefined || (version !== undefined && (version !== "DKIM1" || parsed.tags.keys().next().value !== "v"))) {
    return finding("dkim", "problem", "dkim_invalid_key", details);
  }
  if (!material) return finding("dkim", "problem", "dkim_empty_key", details);
  const key = base64(material);
  if (!key) return finding("dkim", "problem", "dkim_invalid_key", details);
  const type = parsed.tags.get("k")?.toLowerCase() ?? "rsa";
  if (type === "ed25519" && key.length === 32) return finding("dkim", "pass", "dkim_valid", details);
  const keyBits = type === "rsa" ? rsaBits(key) : undefined;
  if (!keyBits) return finding("dkim", "problem", "dkim_invalid_key", details);
  if (keyBits < 1024) return finding("dkim", "problem", "dkim_rsa_too_short", { ...details, keyBits });
  if (keyBits === 1024) return finding("dkim", "advice", "dkim_rsa_1024", { ...details, keyBits });
  return finding("dkim", "pass", "dkim_valid", { ...details, keyBits });
}

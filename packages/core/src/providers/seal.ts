import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { env } from "./env";

function key(): Buffer {
  const settings = env();
  if (settings.SECRETS_KEY) return Buffer.from(settings.SECRETS_KEY, "hex");
  if (settings.FAKE_SERVICES === "1") return createHash("sha256").update(settings.CHECK_STATE_KEY).digest();
  throw new Error("SECRETS_KEY is required for encrypted account and delivery data.");
}

export function seal(purpose: string, text: string): string {
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), nonce).setAAD(Buffer.from(purpose));
  return Buffer.concat([nonce, cipher.update(text, "utf8"), cipher.final(), cipher.getAuthTag()]).toString("base64url");
}

export function unseal(purpose: string, encoded: string): string {
  const bytes = Buffer.from(encoded, "base64url");
  if (bytes.length < 28) throw new Error("Invalid encrypted value.");
  const decipher = createDecipheriv("aes-256-gcm", key(), bytes.subarray(0, 12)).setAAD(Buffer.from(purpose));
  decipher.setAuthTag(bytes.subarray(-16));
  return Buffer.concat([decipher.update(bytes.subarray(12, -16)), decipher.final()]).toString("utf8");
}

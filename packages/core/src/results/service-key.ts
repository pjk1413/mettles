import { createHash, randomBytes } from "node:crypto";
import { checkDigest, now, sameSecret } from "../providers";

export const lifetime = 30 * 24 * 60 * 60_000;

export function generateKey(createdAt: Date): string {
  const token = `${createdAt.getTime().toString(36)}.${randomBytes(24).toString("base64url")}`;
  return `${token}.${checkDigest("result", token)}`;
}

function keyTime(key: string): number | undefined {
  if (!/^[0-9a-z]{1,11}\.[a-z0-9_-]{32}\.[a-z0-9_-]{43}$/i.test(key)) return undefined;
  const [time, random, tag] = key.split(".");
  if (!time || !random || !tag || !sameSecret(tag, checkDigest("result", `${time}.${random}`))) return undefined;
  const value = Number.parseInt(time, 36);
  return Number.isSafeInteger(value) ? value : undefined;
}

export function keyStatus(key: string, at = now()): "valid" | "missing" | "expired" {
  const time = keyTime(key);
  if (time === undefined) return "missing";
  return at.getTime() >= time + lifetime ? "expired" : "valid";
}

export function hashKey(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}

import { createHmac, randomUUID } from "node:crypto";
import type { FormLead } from "../tests/fixtures/form-site";

export function signFixtureInbound(raw: string, secret: string, stamp = Math.floor(Date.now() / 1000)) {
  const id = `fixture_${randomUUID()}`;
  const signature = createHmac("sha256", Buffer.from(secret.slice(6), "base64")).update(`${id}.${stamp}.`).update(raw).digest("base64");
  return { "svix-id": id, "svix-timestamp": String(stamp), "svix-signature": "v1," + signature, "content-type": "application/json" };
}

export function fixtureInboundEvent(address: string, text: string, at = new Date()) {
  return JSON.stringify({ type: "email.received", created_at: at.toISOString(), data: { email_id: randomUUID(), to: [address], text } });
}

export async function receiveFixtureLead(lead: FormLead) {
  const secret = process.env.RESEND_WEBHOOK_SECRET;
  const formAddress = lead.values.email;
  if (!secret || !formAddress) return;
  const body = fixtureInboundEvent(formAddress, lead.values.message ?? "");
  const receiver = new URL("/api/inbound/forms", process.env.WEB_URL ?? "http://localhost:4410");
  if (receiver.protocol !== "http:" || !["localhost", "127.0.0.1"].includes(receiver.hostname)) return;
  await fetch(receiver, { method: "POST", headers: signFixtureInbound(body, secret), body, redirect: "error" });
}

import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { now } from "@mettles/base";
import { env } from "./env";

const limit = 256_000;
const receivedEvent = z.object({
  type: z.literal("email.received"),
  created_at: z.iso.datetime({ offset: true }),
  data: z.object({
    email_id: z.uuid(),
    to: z.array(z.string()).max(100),
    created_at: z.iso.datetime({ offset: true }).optional(),
    text: z.string().max(limit).nullish(),
    html: z.string().max(limit).nullish(),
  }),
});
const content = z.object({ text: z.string().nullish(), html: z.string().nullish() });
type Event = z.infer<typeof receivedEvent>;

export class InvalidInbound extends Error {
  constructor() {
    super("The inbound mail notification could not be verified.");
  }
}

export function inboundEnvelope(raw: Buffer, headers: Headers) {
  const secret = env().RESEND_WEBHOOK_SECRET;
  const id = headers.get("svix-id") ?? "";
  const timestamp = headers.get("svix-timestamp") ?? "";
  const signatures = headers.get("svix-signature") ?? "";
  if (!secret?.startsWith("whsec_") || !/^[A-Za-z0-9_-]{1,250}$/u.test(id) ||
    !/^\d{1,12}$/u.test(timestamp) || signatures.length > 1000 ||
    Math.abs(now().getTime() / 1000 - Number(timestamp)) > 300 || raw.length > limit) throw new InvalidInbound();
  const key = Buffer.from(secret.slice(6), "base64");
  if (key.length < 16) throw new InvalidInbound();
  const expected = createHmac("sha256", key).update(`${id}.${timestamp}.`).update(raw).digest();
  const good = signatures.split(/\s+/u).some(signature => {
    const match = /^v1,([A-Za-z0-9+/]{43}=)$/u.exec(signature);
    return match ? timingSafeEqual(expected, Buffer.from(match[1]!, "base64")) : false;
  });
  if (!good) throw new InvalidInbound();
  try {
    const body: unknown = JSON.parse(raw.toString("utf8"));
    const event = receivedEvent.safeParse(body);
    if (!event.success) throw new InvalidInbound();
    return { id, event: event.data, receivedAt: new Date(event.data.data.created_at ?? event.data.created_at) };
  } catch {
    throw new InvalidInbound();
  }
}

async function limitedJson(response: Response) {
  const reader = response.body?.getReader();
  if (!reader) throw new Error("Inbound content was empty.");
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const chunk = await reader.read();
    if (chunk.done) break;
    size += chunk.value.length;
    if (size > limit) {
      await reader.cancel();
      throw new Error("Inbound content exceeded the size limit.");
    }
    chunks.push(chunk.value);
  }
  return content.parse(JSON.parse(Buffer.concat(chunks).toString("utf8")));
}

export async function inboundContent(event: Event): Promise<string[]> {
  const settings = env();
  if (settings.FAKE_SERVICES === "1") return [event.data.text ?? "", event.data.html ?? ""];
  if (!settings.RESEND_API_KEY) throw new Error("Resend inbound is unavailable.");
  const response = await fetch(new URL(`/emails/receiving/${event.data.email_id}`, "https://api.resend.com"), {
    headers: { authorization: `Bearer ${settings.RESEND_API_KEY}` }, redirect: "error",
    cache: "no-store", signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error("Could not read inbound content.");
  const message = await limitedJson(response);
  return [message.text ?? "", message.html ?? ""];
}

import { createHmac } from "node:crypto";

export function webhookSignature(secret: string, timestamp: string, body: string) {
  return `sha256=${createHmac("sha256", secret).update(timestamp).update(".").update(body).digest("hex")}`;
}

export const webhookVerificationExample = `import { createHmac, timingSafeEqual } from "node:crypto";

export function verifyMettles(rawBody, headers, secret, now = Date.now()) {
  const time = headers.get("x-mettles-timestamp") ?? "";
  const signature = headers.get("x-mettles-signature") ?? "";
  if (!/^\\d{1,12}$/.test(time) || !/^sha256=[0-9a-f]{64}$/.test(signature)) {
    return false;
  }
  if (Math.abs(Math.floor(now / 1000) - Number(time)) > 300) {
    return false;
  }
  const expected = createHmac("sha256", secret)
    .update(time + ".")
    .update(rawBody)
    .digest();
  const received = Buffer.from(signature.slice(7), "hex");
  return timingSafeEqual(expected, received);
}`;

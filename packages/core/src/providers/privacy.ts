import { createHmac } from "node:crypto";
import { env } from "./env";

export function checkDigest(purpose: "limit" | "result" | "account-link" | "account-session" | "alert-link" | "job-ping" | "slack-state" | "form-attempt" | "form-inbound" | "client-report", value: string): string {
  return createHmac("sha256", env().CHECK_STATE_KEY).update(purpose).update("\0").update(value).digest("base64url");
}

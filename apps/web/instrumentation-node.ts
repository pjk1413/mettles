import { env, log } from "@mettles/core/providers";

export function start(): void {
  try {
    env();
  } catch (error) {
    log.error("startup_refused", { reason: error instanceof Error ? error.message : "unknown" });
    process.exit(1);
  }
}

/** The digest links a visitor's error page to this line without printing the error's contents. */
export function reportError(error: unknown, method: string): void {
  const digest = error && typeof error === "object" && "digest" in error ? String(error.digest) : undefined;
  log.error("unexpected_error", { digest, method });
}

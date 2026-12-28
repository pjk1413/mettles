import type { Instrumentation } from "next";

// The positive checks let Next drop this code from its unused Edge bundle.
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === "nodejs") (await import("./instrumentation-node")).start();
}

export const onRequestError: Instrumentation.onRequestError = async (error, request) => {
  if (process.env.NEXT_RUNTIME === "nodejs") (await import("./instrumentation-node")).reportError(error, request.method);
};

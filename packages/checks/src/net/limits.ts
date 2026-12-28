import type { Failure, NetResult } from "./types";

export class NetworkError extends Error {
  constructor(readonly reason: Failure) {
    super(reason);
  }
}

export async function within<T>(parent: AbortSignal | undefined, milliseconds: number, run: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  const signal = parent ? AbortSignal.any([parent, controller.signal]) : controller.signal;
  signal.throwIfAborted();
  const timer = setTimeout(() => controller.abort(new NetworkError("timeout")), milliseconds);
  try {
    return await run(signal);
  } catch (error) {
    signal.throwIfAborted();
    throw error;
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}

export async function result<T>(run: () => Promise<T>): Promise<NetResult<T>> {
  try {
    return { ok: true, value: await run() };
  } catch (error) {
    if (error instanceof NetworkError) return { ok: false, reason: error.reason };
    if (error && typeof error === "object" && "code" in error && error.code === "ECONNREFUSED") {
      return { ok: false, reason: "connection_refused" };
    }
    return { ok: false, reason: "unavailable" };
  }
}

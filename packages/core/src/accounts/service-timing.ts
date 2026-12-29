import { setTimeout } from "node:timers/promises";

export async function privateResponse<T>(work: () => Promise<T>): Promise<T> {
  const started = performance.now();
  try {
    return await work();
  } finally {
    // Give success, absence and refusal the same minimum response time.
    const remaining = 750 - (performance.now() - started);
    if (remaining > 0) await setTimeout(remaining);
  }
}

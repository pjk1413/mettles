// The list of things a tick does. Each feature that needs scheduled work adds one entry.
const steps: Record<string, () => Promise<number>> = {};

export async function tick(): Promise<Record<string, number>> {
  const done: Record<string, number> = {};
  for (const [name, step] of Object.entries(steps)) done[name] = await step();
  return done;
}

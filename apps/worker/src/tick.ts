import { purgeAccounts } from "@mettles/core/accounts";
import { purgeCheckLimits } from "@mettles/core/limits";
import { retryMessages } from "@mettles/core/outbox";
import { purgeResults, runWaitingResults } from "@mettles/core/results";
import { purgeWatchHistory, runWatching } from "@mettles/core/watching";

// The list of things a tick does. Each feature that needs scheduled work adds one entry.
const steps: Record<string, () => Promise<number>> = {
  watched: runWatching,
  expiredWatchHistory: purgeWatchHistory,
  expiredResults: purgeResults,
  expiredLimits: purgeCheckLimits,
  resultParts: runWaitingResults,
  messages: retryMessages,
  expiredAccounts: purgeAccounts,
};

export async function tick(): Promise<Record<string, number>> {
  const done: Record<string, number> = {};
  for (const [name, step] of Object.entries(steps)) done[name] = await step();
  return done;
}

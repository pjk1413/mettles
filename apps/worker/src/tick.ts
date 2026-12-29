import { purgeInboundReceipts, watchForms } from "@mettles/core/forms";
import { purgeAlertLinks, queueWatchAlerts } from "@mettles/core/alerts";
import { purgeAccounts, retryAuthDeletions } from "@mettles/core/accounts";
import { purgeSlackStates, sendIntegrations } from "@mettles/core/integrations";
import { watchJobs } from "@mettles/core/jobs";
import { purgeCheckLimits } from "@mettles/core/limits";
import { retryMessages } from "@mettles/core/outbox";
import { watchProofs } from "@mettles/core/proofs";
import { purgeResults, runWaitingResults } from "@mettles/core/results";
import { purgeWatchHistory, runWatchCycle } from "@mettles/core/watching";

// The list of things a tick does. Each feature that needs scheduled work adds one entry.
const steps: Record<string, () => Promise<number>> = {
  expiredAlertLinks: purgeAlertLinks,
  expiredSlackStates: purgeSlackStates,
  expiredInboundReceipts: purgeInboundReceipts,
  expiredWatchHistory: purgeWatchHistory,
  expiredResults: purgeResults,
  expiredLimits: purgeCheckLimits,
  resultParts: runWaitingResults,
  expiredAccounts: purgeAccounts,
  authDeletions: retryAuthDeletions,
};

export async function tick(): Promise<Record<string, number>> {
  const cycle = await runWatchCycle();
  const done: Record<string, number> = {
    watched: cycle.watched, overdueJobs: await watchJobs(), proofChecks: await watchProofs(), formTests: await watchForms(), queuedAlerts: cycle.suspect ? 0 : await queueWatchAlerts(),
  };
  for (const [name, step] of Object.entries(steps)) done[name] = await step();
  done.messages = await retryMessages(cycle.suspect);
  done.integrations = cycle.suspect ? 0 : await sendIntegrations();
  return done;
}

import { env, log } from "@mettles/core/providers";
import { workerServer } from "./server";
import { tick } from "./tick";

// Cloud Run sets PORT. `--once` runs a single tick and exits, for local work and tests.
try {
  const settings = env();
  if (process.argv.includes("--once")) {
    log.info("tick_done", await tick());
    process.exit(0);
  }
  const port = Number(process.env.PORT ?? 3101);
  workerServer(settings.TASKS_TOKEN, tick).listen(port, () => log.info("worker_started", { port }));
} catch (error) {
  log.error("startup_refused", { reason: error instanceof Error ? error.message : "unknown" });
  process.exit(1);
}

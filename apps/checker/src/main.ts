import { log } from "@mettles/base";
import { readEnv } from "./env";
import { checkerServer } from "./server";

try {
  const settings = readEnv(process.env);
  checkerServer(settings).listen(settings.PORT, () => log.info("checker_started", { port: settings.PORT }));
} catch (error) {
  log.error("startup_refused", { reason: error instanceof Error ? error.message : "unknown" });
  process.exit(1);
}

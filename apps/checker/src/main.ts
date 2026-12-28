import { readFileSync } from "node:fs";
import { fixtureOptions } from "@mettles/checks/net";
import { log } from "@mettles/base";
import { readEnv } from "./env";
import { checkerServer } from "./server";

try {
  const settings = readEnv(process.env);
  const fixture = settings.FIXTURE_INTERNET === "1" ? fixtureOptions(readFileSync("tests/fixtures/internet/fixture-cert.pem")) : undefined;
  checkerServer(settings, fixture).listen(settings.PORT, () => log.info("checker_started", { port: settings.PORT }));
} catch (error) {
  log.error("startup_refused", { reason: error instanceof Error ? error.message : "unknown" });
  process.exit(1);
}

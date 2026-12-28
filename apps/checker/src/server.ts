import { createServer, type Server } from "node:http";
import { log, sameSecret } from "@mettles/base";
import { createNetwork, type FixtureNetwork } from "@mettles/checks/net";
import type { CheckerEnv } from "./env";
import { checkRoutes } from "./routes";

const BODY_LIMIT = 100_000;

function decode(body: Buffer): unknown {
  try {
    return JSON.parse(body.toString("utf8"));
  } catch {
    return undefined;
  }
}

/** Internal service. Every route except /health needs CHECKER_TOKEN. */
export function checkerServer(settings: Pick<CheckerEnv, "CHECKER_TOKEN"> & Partial<Pick<CheckerEnv, "FAKE_SERVICES">>, fixture?: FixtureNetwork): Server {
  const routes = checkRoutes(createNetwork({ fakeServices: settings.FAKE_SERVICES ?? "0", fixture }));
  return createServer((request, response) => {
    const reply = (status: number, body: unknown) => response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
    if (request.method === "GET" && request.url === "/health") return void reply(200, { ok: true });
    if (!sameSecret(request.headers["x-checker-token"]?.toString(), settings.CHECKER_TOKEN)) return void reply(401, { error: { code: "unauthorized", message: "Send the checker token." } });
    const route = request.method === "POST" ? routes.get(request.url ?? "") : undefined;
    if (!route) {
      return void reply(404, { error: { code: "unknown_check", message: "There is no check with that name." } });
    }

    const chunks: Buffer[] = [];
    let size = 0;
    request.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > BODY_LIMIT) request.destroy();
      else chunks.push(chunk);
    });
    request.on("end", async () => {
      const body = decode(Buffer.concat(chunks));
      const lifetime = new AbortController();
      response.once("close", () => lifetime.abort());
      try {
        const result = await route(body, lifetime.signal);
        if (!response.destroyed) reply(result.status, result.body);
      } catch {
        if (!response.destroyed) reply(500, { error: { code: "check_failed", message: "The check couldn't finish." } });
      }
    });
    request.on("error", () => log.warn("request_dropped"));
  });
}

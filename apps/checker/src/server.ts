import { createServer, type Server } from "node:http";
import { log, sameSecret } from "@mettles/base";
import type { CheckerEnv } from "./env";

const BODY_LIMIT = 100_000;

/** Internal service. Every route except /health needs CHECKER_TOKEN. F02 adds the first real check. */
export function checkerServer(settings: Pick<CheckerEnv, "CHECKER_TOKEN">): Server {
  return createServer((request, response) => {
    const reply = (status: number, body: unknown) => response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
    if (request.method === "GET" && request.url === "/health") return void reply(200, { ok: true });
    if (!sameSecret(request.headers["x-checker-token"]?.toString(), settings.CHECKER_TOKEN)) return void reply(401, { error: { code: "unauthorized", message: "Send the checker token." } });
    let size = 0;
    request.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > BODY_LIMIT) request.destroy();
    });
    request.on("end", () => reply(404, { error: { code: "unknown_check", message: "There is no check with that name." } }));
    request.on("error", () => log.warn("request_dropped"));
  });
}

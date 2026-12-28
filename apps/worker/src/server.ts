import { createServer, type Server } from "node:http";
import { dbIsUp, log, sameSecret } from "@mettles/core/providers";

export type Tick = () => Promise<Record<string, number>>;

/** The scheduler calls POST /tick every 5 minutes. A tick finds work that is due, so a missed or repeated call is harmless. */
export function workerServer(tasksToken: string, tick: Tick): Server {
  return createServer((request, response) => {
    const reply = (status: number, body: unknown) => response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
    const answer = async () => {
      if (request.method === "GET" && request.url === "/health") {
        const ok = await dbIsUp();
        return reply(ok ? 200 : 503, { ok });
      }
      if (!sameSecret(request.headers["x-tasks-token"]?.toString(), tasksToken)) return reply(401, { error: { code: "unauthorized", message: "Send the tasks token." } });
      if (request.method === "POST" && request.url === "/tick") return reply(200, { done: await tick() });
      return reply(404, { error: { code: "not_found", message: "Use POST /tick." } });
    };
    answer().catch(() => {
      log.error("tick_failed");
      reply(500, { error: { code: "tick_failed", message: "The tick failed. The next one will pick up its work." } });
    });
  });
}

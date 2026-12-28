import { createServer, type Server } from "node:http";
import { log, sameSecret } from "@mettles/base";
import { checkMail, mailInput } from "@mettles/checks/mail";
import { createNetwork, type FixtureNetwork } from "@mettles/checks/net";
import { z } from "zod";
import type { CheckerEnv } from "./env";

const BODY_LIMIT = 100_000;
const networkInput = z.strictObject({ url: z.string().min(1).max(2048) });

function decode(body: Buffer): unknown {
  try {
    return JSON.parse(body.toString("utf8"));
  } catch {
    return undefined;
  }
}

/** Internal service. Every route except /health needs CHECKER_TOKEN. */
export function checkerServer(settings: Pick<CheckerEnv, "CHECKER_TOKEN"> & Partial<Pick<CheckerEnv, "FAKE_SERVICES">>, fixture?: FixtureNetwork): Server {
  const network = createNetwork({ fakeServices: settings.FAKE_SERVICES ?? "0", fixture });
  return createServer((request, response) => {
    const reply = (status: number, body: unknown) => response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
    if (request.method === "GET" && request.url === "/health") return void reply(200, { ok: true });
    if (!sameSecret(request.headers["x-checker-token"]?.toString(), settings.CHECKER_TOKEN)) return void reply(401, { error: { code: "unauthorized", message: "Send the checker token." } });
    if (request.method !== "POST" || !["/run/network", "/run/mail"].includes(request.url ?? "")) {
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
      if (request.url === "/run/mail") {
        const input = mailInput.safeParse(body);
        if (!input.success) return void reply(400, { error: { code: "bad_input", message: input.error.issues[0]?.message } });
        try {
          const findings = await checkMail(input.data, network.dns, lifetime.signal);
          if (!response.destroyed) reply(200, { findings });
        } catch {
          if (!response.destroyed) reply(500, { error: { code: "check_failed", message: "The mail check couldn't finish." } });
        }
        return;
      }
      const input = networkInput.safeParse(body);
      if (!input.success) return void reply(400, { error: { code: "bad_input", message: "Enter a URL." } });
      const check = await network.request(input.data.url, { method: "HEAD", signal: lifetime.signal });
      if (!response.destroyed) reply(200, check.ok ? { status: "reachable", httpStatus: check.value.status } : { status: "unknown", reason: check.reason });
    });
    request.on("error", () => log.warn("request_dropped"));
  });
}

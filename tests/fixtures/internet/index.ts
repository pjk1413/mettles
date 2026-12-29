import { createSocket, type Socket } from "node:dgram";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { createServer as createHttpsServer } from "node:https";
import { createServer as createTcpServer } from "node:net";
import { TLSSocket } from "node:tls";
import packet, { type Question } from "dns-packet";
import { fixtureDnsPorts as dnsPorts, fixtureHttpPort as httpPort, fixtureHttpsPort as httpsPort, fixtureOptions } from "../../../packages/checks/src/net/loopback";
import { defaultDns, type DnsReply } from "./sites";

const loopback = "127.0.0.1";
// These public test fixtures are used only by the loopback HTTPS server.
const key = readFileSync(new URL("./fixture-key.pem", import.meta.url));
const cert = readFileSync(new URL("./fixture-cert.pem", import.meta.url));

type DnsCall = Question & { resolver: number; transport: "udp" | "tcp"; recursive: boolean };
type DnsRule = (query: DnsCall, callCount: number) => DnsReply;
type WebCall = {
  host: string; path: string; method: string; servername?: string | false;
  cookie?: string;
  post?: { body: string; timestamp?: string; signature?: string; contentType?: string };
};
type WebReply = {
  status?: number;
  headers?: Record<string, string>;
  body?: string | Buffer;
  delayMs?: number;
  drop?: boolean;
  stream?: (response: ServerResponse) => void;
};

export async function fixtureInternet() {
  const dnsCalls: DnsCall[] = [];
  const webCalls: WebCall[] = [];
  const dnsRules = new Map<string, DnsRule>();
  const webRules = new Map<string, (call: WebCall) => WebReply>();
  const timers = new Set<ReturnType<typeof setTimeout>>();
  function later(delay: number, run: () => void) {
    const timer = setTimeout(() => { timers.delete(timer); run(); }, delay);
    timers.add(timer);
    return () => { clearTimeout(timer); timers.delete(timer); };
  }

  function replyDns(data: Buffer, resolver: number, transport: DnsCall["transport"], send: (message: Buffer) => void) {
    const query = packet.decode(data);
    const question = query.questions?.[0];
    if (query.type !== "query" || !question) return;
    const call = { ...question, resolver, transport, recursive: query.flag_rd };
    dnsCalls.push(call);
    const count = dnsCalls.filter(item => item.name === call.name && item.type === call.type).length;
    const reply = dnsRules.get(`${call.name}:${call.type}`)?.(call, count) ?? defaultDns(call);
    if (reply.drop) return;
    const flags = (query.flag_rd ? packet.RECURSION_AVAILABLE : packet.AUTHORITATIVE_ANSWER) | (reply.rcode ?? 0) | (reply.truncated ? packet.TRUNCATED_RESPONSE : 0);
    const message = packet.encode({ type: "response", id: query.id, flags, questions: [question], answers: reply.answers ?? [] });
    if (reply.delayMs) later(reply.delayMs, () => send(message));
    else send(message);
  }

  function setupDns(server: Socket, resolver: number) {
    server.on("message", (data, peer) => replyDns(data, resolver, "udp", message => server.send(message, peer.port, peer.address)));
  }

  function setupTcpDns(port: number, resolver: number) {
    return createTcpServer(socket => {
      let query = Buffer.alloc(0);
      socket.on("error", () => socket.destroy());
      socket.on("data", (chunk: Buffer) => {
        query = Buffer.concat([query, chunk]);
        if (query.length < 2 || query.length < 2 + query.readUInt16BE(0)) return;
        socket.pause();
        replyDns(query.subarray(2), resolver, "tcp", message => {
          const length = Buffer.alloc(2);
          length.writeUInt16BE(message.length);
          socket.end(Buffer.concat([length, message]));
        });
      });
    }).listen(port, loopback);
  }

  function onWeb(request: IncomingMessage, response: ServerResponse) {
    const host = request.headers.host ?? "";
    const path = request.url ?? "/";
    const method = request.method ?? "GET";
    const servername = request.socket instanceof TLSSocket ? request.socket.servername ?? undefined : undefined;
    const reply = (call: WebCall) => {
      webCalls.push(call);
      const handle = webRules.get(`${host}${path}`) ?? webRules.get(`${host}${path.split("?")[0]}`);
      const rule = handle?.(call) ?? { body: `Fixture for ${host}` };
      if (rule.drop) return response.destroy();
      const send = () => {
        response.writeHead(rule.status ?? 200, rule.headers);
        if (rule.stream) rule.stream(response);
        else response.end(rule.body);
      };
      if (rule.delayMs) response.once("close", later(rule.delayMs, send));
      else send();
    };
    const cookie = request.headers.cookie;
    if (method !== "POST") return void reply({ host, path, method, servername, ...(cookie ? { cookie } : {}) });
    let body = "";
    request.setEncoding("utf8");
    request.on("data", (chunk: string) => {
      body += chunk;
      if (body.length > 100_000) request.destroy();
    });
    request.on("end", () => reply({ host, path, method, servername, cookie, post: {
      body, timestamp: request.headers["x-mettles-timestamp"]?.toString(), signature: request.headers["x-mettles-signature"]?.toString(),
      contentType: request.headers["content-type"],
    } }));
  }

  const dns = dnsPorts.map((port, resolver) => {
    const server = createSocket("udp4");
    setupDns(server, resolver);
    server.bind(port, loopback);
    return server;
  });
  const tcp = dnsPorts.map(setupTcpDns);
  const http = createServer(onWeb).listen(httpPort, loopback);
  const https = createHttpsServer({ cert, key }, onWeb).listen(httpsPort, loopback);
  await Promise.all([...dns, ...tcp, http, https].map(server => once(server, "listening")));

  return {
    options: fixtureOptions(cert),
    dnsCalls,
    webCalls,
    dns(name: string, type: Question["type"], rule: DnsReply | DnsRule) {
      dnsRules.set(`${name}:${type}`, typeof rule === "function" ? rule : () => rule);
    },
    web(host: string, path: string, rule: WebReply | ((call: WebCall) => WebReply)) {
      webRules.set(`${host}${path}`, typeof rule === "function" ? rule : () => rule);
    },
    certificate(host: string, replacement = cert.toString("utf8")) {
      https.addContext(host, { key, cert: replacement });
    },
    reset() {
      dnsCalls.length = 0;
      webCalls.length = 0;
      dnsRules.clear();
      webRules.clear();
    },
    async connections() {
      const counts = await Promise.all([http, https].map(server => new Promise<number>((resolve, reject) => {
        server.getConnections((error, count) => { if (error) reject(error); else resolve(count); });
      })));
      return counts.reduce((sum, count) => sum + count, 0);
    },
    async close() {
      for (const timer of timers) clearTimeout(timer);
      await Promise.all([
        ...[...dns, ...tcp].map(server => new Promise<void>(resolve => server.close(() => resolve()))),
        ...[http, https].map(server => new Promise<void>(resolve => {
          server.close(() => resolve());
          server.closeAllConnections();
        })),
      ]);
    },
  };
}

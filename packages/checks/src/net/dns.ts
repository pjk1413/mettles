import { randomInt } from "node:crypto";
import { createSocket } from "node:dgram";
import { isIP, createConnection } from "node:net";
import packet from "dns-packet";
import { NetworkError, within } from "./limits";
import type { DnsResponse, DnsType, ResolverAddress } from "./types";

function udp(server: ResolverAddress, query: Buffer, signal: AbortSignal): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const socket = createSocket(isIP(server.address) === 6 ? "udp6" : "udp4");
    let settled = false;
    const abort = () => finish(signal.reason);
    function finish(error: unknown, message?: Buffer): void {
      if (settled) return;
      settled = true;
      signal.removeEventListener("abort", abort);
      socket.close();
      if (message) resolve(message);
      else reject(error);
    }
    socket.once("error", finish);
    socket.once("message", (message) => finish(undefined, message));
    signal.addEventListener("abort", abort, { once: true });
    socket.connect(server.port, server.address, (error?: Error) => {
      if (error) return finish(error);
      if (settled) return;
      socket.send(query, sendError => { if (sendError) finish(sendError); });
    });
  });
}

function tcp(server: ResolverAddress, query: Buffer, signal: AbortSignal): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const socket = createConnection({ host: server.address, port: server.port }, () => {
      const size = Buffer.alloc(2);
      size.writeUInt16BE(query.length);
      socket.write(Buffer.concat([size, query]));
    });
    let reply = Buffer.alloc(0);
    const abort = () => finish(signal.reason);
    function finish(error: unknown, message?: Buffer): void {
      signal.removeEventListener("abort", abort);
      socket.destroy();
      if (message) resolve(message);
      else reject(error);
    }
    socket.once("error", finish);
    socket.once("end", () => finish(new NetworkError("unavailable")));
    signal.addEventListener("abort", abort, { once: true });
    socket.on("data", (chunk: Buffer) => {
      reply = Buffer.concat([reply, chunk]);
      if (reply.length >= 2 && reply.length >= 2 + reply.readUInt16BE(0)) {
        finish(undefined, reply.subarray(2, 2 + reply.readUInt16BE(0)));
      }
    });
  });
}

async function ask(server: ResolverAddress, name: string, type: DnsType, signal: AbortSignal, recursive: boolean): Promise<DnsResponse> {
  const id = randomInt(65536);
  const query = packet.encode({ type: "query", id, flags: recursive ? packet.RECURSION_DESIRED : 0, questions: [{ name, type }] });
  let reply = await udp(server, query, signal);
  // UDP messages can be truncated before their answer records can be decoded.
  if (reply.length >= 12 && reply.readUInt16BE(0) === id && (reply.readUInt16BE(2) & packet.TRUNCATED_RESPONSE) !== 0) {
    reply = await tcp(server, query, signal);
  }
  const response = packet.decode(reply);
  const question = response.questions?.[0];
  if (response.id !== id || response.type !== "response" || response.questions?.length !== 1 ||
      question?.name.toLowerCase() !== name || question.type !== type || response.flag_tc || (!recursive && !response.flag_aa)) {
    throw new NetworkError("unavailable");
  }
  const rcode = reply.readUInt16BE(2) & 0x0f;
  if (rcode !== 0 && rcode !== 3) throw new NetworkError("unavailable");
  return { rcode: rcode === 3 ? "NXDOMAIN" : "NOERROR", answers: response.answers ?? [] };
}

export function dnsQuery(
  servers: readonly ResolverAddress[], dnsMs: number, name: string, type: DnsType, parent?: AbortSignal, recursive = true,
): Promise<DnsResponse> {
  async function tryServers(): Promise<DnsResponse> {
    let failure: unknown = new NetworkError("unavailable");
    for (const server of servers.slice(0, 2)) {
      try {
        return await within(parent, dnsMs, (signal) => ask(server, name, type, signal, recursive));
      } catch (error) {
        parent?.throwIfAborted();
        failure = error;
      }
    }
    throw failure;
  }
  return tryServers();
}

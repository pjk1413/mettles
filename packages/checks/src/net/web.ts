import { request as httpRequest, type IncomingMessage } from "node:http";
import { request as httpsRequest } from "node:https";
import { Transform, Writable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createBrotliDecompress, createGunzip, createInflate } from "node:zlib";
import { checkServerIdentity, connect as tlsConnect } from "node:tls";
import { NetworkError } from "./limits";
import type { Certificate, FormPayload, ResolverAddress, WebhookPayload } from "./types";

function capped(limit: number): Transform {
  let size = 0;
  return new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      size += chunk.length;
      if (size > limit) callback(new NetworkError("body_limit"));
      else callback(null, chunk);
    },
  });
}

export async function readBody(response: IncomingMessage, limit: number, signal: AbortSignal): Promise<Buffer> {
  const encoding = response.headers["content-encoding"]?.toLowerCase().trim();
  const decoder = encoding === "gzip" ? createGunzip()
    : encoding === "br" ? createBrotliDecompress()
    : encoding === "deflate" ? createInflate()
    : undefined;
  if (!decoder && encoding && encoding !== "identity") {
    response.destroy();
    throw new NetworkError("unavailable");
  }
  const parts: Buffer[] = [];
  const collector = new Writable({
    write(chunk: Buffer, _encoding, callback) {
      parts.push(chunk);
      callback();
    },
  });
  if (decoder) {
    await pipeline(response, capped(limit), decoder, capped(limit), collector, { signal });
  } else {
    await pipeline(response, capped(limit), collector, { signal });
  }
  return Buffer.concat(parts);
}

export function requestPinned(
  url: URL, destination: ResolverAddress,
  outbound: { method: "GET" | "HEAD" } | { method: "POST"; webhook: WebhookPayload } | { method: "GET" | "POST"; form: FormPayload },
  signal: AbortSignal, ca?: Buffer,
): Promise<IncomingMessage> {
  return new Promise((resolve, reject) => {
    const request = url.protocol === "https:" ? httpsRequest : httpRequest;
    const webhook = "webhook" in outbound ? outbound.webhook : null;
    const form = "form" in outbound ? outbound.form : null;
    const body = webhook?.body ?? form?.body;
    const outgoing = request({
      hostname: destination.address,
      port: destination.port,
      path: url.pathname + url.search,
      method: outbound.method,
      agent: false,
      signal,
      servername: url.hostname.replace(/\.$/, ""),
      ca,
      headers: {
        host: url.host,
        ...(webhook ? {
          "content-type": "application/json",
          "content-length": Buffer.byteLength(webhook.body),
          "x-mettles-timestamp": webhook.timestamp,
          "x-mettles-signature": webhook.signature,
        } : { "accept-encoding": "gzip, deflate, br" }),
        ...(form?.body && form.contentType ? { "content-type": form.contentType, "content-length": form.body.length } : {}),
        ...(form?.cookie ? { cookie: form.cookie } : {}),
      },
    }, resolve);
    outgoing.once("error", reject);
    outgoing.end(body);
  });
}

export function readCertificate(
  url: URL, destination: ResolverAddress, signal: AbortSignal, ca?: Buffer,
): Promise<Certificate> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const servername = url.hostname.replace(/\.$/, "");
    const socket = tlsConnect({
      host: destination.address,
      port: destination.port,
      servername,
      ca,
      rejectUnauthorized: false,
    });
    const abort = () => finish(signal.reason);
    function finish(error: unknown, value?: Certificate) {
      signal.removeEventListener("abort", abort);
      socket.destroy();
      if (value) resolve(value);
      else reject(error);
    }
    signal.addEventListener("abort", abort, { once: true });
    socket.once("error", finish);
    socket.once("end", () => finish(new NetworkError("unavailable")));
    socket.once("secureConnect", () => {
      const certificate = socket.getPeerCertificate();
      if (!certificate.valid_to) return finish(new NetworkError("unavailable"));
      finish(undefined, {
        certificate,
        trusted: socket.authorized,
        nameMatches: checkServerIdentity(servername, certificate) === undefined,
      });
    });
  });
}

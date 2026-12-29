import type { IncomingHttpHeaders } from "node:http";
import type { PeerCertificate } from "node:tls";
import type { Answer, Question } from "dns-packet";

export type Failure = "refused" | "timeout" | "unavailable" | "connection_refused" | "no_address" |
  "body_limit" | "redirect_loop" | "redirect_limit" | "skipped";

export type NetResult<T> = { ok: true; value: T } | { ok: false; reason: Failure };

export type DnsType = Question["type"];
export type DnsResponse = { rcode: "NOERROR" | "NXDOMAIN"; answers: Answer[] };
export type ResolverAddress = { address: string; port: number };

export type RedirectHop = { from: string; to: string; status: number };

export type WebResponse = {
  url: string;
  redirects: string[];
  status: number;
  headers: IncomingHttpHeaders;
  body: Buffer;
};

export type Certificate = { certificate: PeerCertificate; trusted: boolean; nameMatches: boolean };

export const networkLimits = {
  dnsMs: 5000,
  requestMs: 10_000,
  bytes: 2 * 1024 * 1024,
  redirects: 10,
  checkMs: 60_000,
};

export type FixtureNetwork = {
  nameServers: readonly ResolverAddress[];
  httpPort: number;
  httpsPort: number;
  ca: Buffer;
  authoritativePorts?: Readonly<Record<string, number>>;
  timeouts?: Partial<Pick<typeof networkLimits, "dnsMs" | "requestMs" | "checkMs">>;
};

export type RequestOptions = {
  method?: "GET" | "HEAD";
  headersOnly?: boolean;
  signal?: AbortSignal;
  onRedirect?: (hop: RedirectHop) => void;
  allowUrl?: (url: URL) => boolean;
  schedule?: <T>(host: string, open: () => Promise<T>) => Promise<T>;
};

export type WebhookPayload = { body: string; timestamp: string; signature: string };
export type FormPayload = { method: "GET" | "POST"; body?: Buffer; contentType?: string; cookie?: string };

export type Network = {
  dns(name: string, type: DnsType, signal?: AbortSignal): Promise<NetResult<DnsResponse>>;
  dnsAt(server: string, name: string, type: DnsType, signal?: AbortSignal): Promise<NetResult<DnsResponse>>;
  request(url: string, options?: RequestOptions): Promise<NetResult<WebResponse>>;
  postWebhook(url: string, payload: WebhookPayload, signal?: AbortSignal): Promise<NetResult<number>>;
  submitForm(url: string, payload: FormPayload, signal?: AbortSignal): Promise<NetResult<number>>;
  certificate(url: string, signal?: AbortSignal): Promise<NetResult<Certificate>>;
};

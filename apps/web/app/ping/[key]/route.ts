import { pingJob } from "@mettles/core/jobs";

type RouteContext = { params: Promise<{ key: string }> };

async function accept(request: Request, { params }: RouteContext) {
  const { key } = await params;
  const result = await pingJob(key);
  const status = result === "ok" ? 200 : result === "limited" ? 429 : 404;
  const body = result === "ok" ? "ok" : result === "limited" ? "Try again in a minute." : "Not found.";
  const headers = {
    "content-type": "text/plain; charset=utf-8",
    "cache-control": "no-store",
    "referrer-policy": "no-referrer",
    ...(result === "limited" ? { "retry-after": "60" } : {}),
  };
  return new Response(request.method === "HEAD" ? null : body, { status, headers });
}

export const GET = accept;
export const HEAD = accept;
export const POST = accept;

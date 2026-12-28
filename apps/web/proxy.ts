import { keyStatus } from "@mettles/core/results";
import { NextResponse, type NextRequest } from "next/server";

export const config = { matcher: "/r/:key/:tool?" };

const privacy = {
  "cache-control": "no-store",
  "content-type": "text/html; charset=utf-8",
  "referrer-policy": "no-referrer",
  "x-robots-tag": "noindex, nofollow",
};

function resultMessage(expired: boolean): NextResponse {
  const title = expired ? "This result has expired" : "There's nothing on this hook";
  const message = expired ? "Shared results last 30 days. Run a new check to see the domain as it is now."
    : "The page may have moved, or the address has a typo.";
  const action = expired ? "Check again" : "Go to the home page";
  return new NextResponse(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>${title} | Mettles</title>
<style>
body{font:17px/1.5 system-ui,sans-serif;color:#16181d;margin:0;padding:52px 24px}
main{max-width:480px;margin:auto;background:#f2f3f6;border-radius:12px;padding:26px}
h1{font-size:22px;line-height:1.2;margin:0} a{display:inline-flex;min-height:48px;align-items:center;padding:0 22px;background:#16181d;color:white;border-radius:8px;text-decoration:none;font-weight:700}
a:focus-visible{outline:3px solid #ff5a36;outline-offset:2px}
</style></head>
<body><main><h1>${title}</h1><p>${message}</p><a href="/#check">${action}</a></main></body></html>`, {
    status: expired ? 410 : 404,
    headers: privacy,
  });
}

export function proxy(request: NextRequest): NextResponse {
  const key = request.nextUrl.pathname.split("/")[2] ?? "";
  const status = keyStatus(key);
  return status === "valid" ? NextResponse.next() : resultMessage(status === "expired");
}

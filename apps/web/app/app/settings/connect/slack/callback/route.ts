import { BadRequest, parseQuery } from "@mettles/core/http";
import { finishSlack } from "@mettles/core/integrations";
import { env } from "@mettles/core/providers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { billingViewer } from "../../../../../billing-viewer";

const root = "/app/settings/connect";
const input = z.object({ state: z.string().max(43), code: z.string().max(512).optional() });

export async function GET(request: Request) {
  const { workspaceId } = await billingViewer(root);
  let result = "state";
  try {
    const { state, code } = parseQuery(request.url, input);
    result = await finishSlack(workspaceId, state, code);
  } catch (error) {
    if (!(error instanceof BadRequest)) throw error;
  }
  const destination = new URL(`${root}?message=${encodeURIComponent(result)}`, env().WEB_URL);
  const response = NextResponse.redirect(destination, 303);
  response.headers.set("cache-control", "no-store");
  response.headers.set("referrer-policy", "no-referrer");
  return response;
}

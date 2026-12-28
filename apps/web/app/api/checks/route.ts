import { BadRequest, errorResponse, parseJson } from "@mettles/core/http";
import { z } from "zod";
import { reportError } from "../../../instrumentation-node";
import { waitText } from "../../check-copy";
import { requestFreeCheck } from "../../free-check";

const body = z.strictObject({ domain: z.string().max(1024) });

export async function POST(request: Request): Promise<Response> {
  try {
    const { domain } = await parseJson(request, body);
    const started = await requestFreeCheck(domain, request.headers);
    if (started.state === "invalid") return errorResponse(400, "bad_domain", "Include the ending, such as northpine.example.");
    if (started.state === "off") return errorResponse(503, "checks_paused", "Free checks are paused. Earlier result links still work.");
    if (started.state === "limited") {
      const response = errorResponse(429, "too_many_checks", `You can run more in ${waitText(started.retrySeconds)}. Earlier result links still work.`);
      response.headers.set("retry-after", String(started.retrySeconds));
      return response;
    }
    return Response.json({ key: started.key, href: `/r/${started.key}` }, { status: 201 });
  } catch (error) {
    if (error instanceof BadRequest) return errorResponse(400, error.code, error.message);
    reportError(error, "POST");
    return errorResponse(500, "check_failed", "We couldn't start this check.");
  }
}

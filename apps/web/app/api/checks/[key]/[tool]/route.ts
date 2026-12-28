import { errorResponse } from "@mettles/core/http";
import { keyStatus, runResultPart, toolSchema } from "@mettles/core/results";
import { reportError } from "../../../../../instrumentation-node";

export async function POST(_request: Request, { params }: { params: Promise<{ key: string; tool: string }> }): Promise<Response> {
  const { key, tool } = await params;
  const parsed = toolSchema.safeParse(tool);
  if (!parsed.success) return errorResponse(404, "not_found", "There is no check with that name.");
  try {
    const status = keyStatus(key);
    if (status === "missing") return errorResponse(404, "not_found", "There is no result at this address.");
    if (status === "expired") return errorResponse(410, "expired", "This result has expired.");
    await runResultPart(key, parsed.data);
    return new Response(null, { status: 204 });
  } catch (error) {
    reportError(error, "POST");
    return errorResponse(500, "check_failed", "We couldn't finish this part.");
  }
}

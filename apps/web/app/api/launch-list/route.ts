import { BadRequest, errorResponse, parseJson } from "@mettles/core/http";
import { joinInput, joinLaunchList } from "@mettles/core/launch-list";

export async function POST(request: Request): Promise<Response> {
  try {
    await joinLaunchList(await parseJson(request, joinInput));
    return Response.json({ ok: true }, { status: 201 });
  } catch (error) {
    if (error instanceof BadRequest) return errorResponse(400, error.code, error.message);
    throw error;
  }
}

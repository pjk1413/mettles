import { dbIsUp } from "@mettles/core/providers";

/** 200 { ok: true } when the database answers, otherwise 503. */
export async function GET(): Promise<Response> {
  const ok = await dbIsUp();
  return Response.json({ ok }, { status: ok ? 200 : 503 });
}

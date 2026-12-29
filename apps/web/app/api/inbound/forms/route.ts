import { receiveFormMail } from "@mettles/core/forms";
import { errorResponse } from "@mettles/core/http";
import { InvalidInbound } from "@mettles/core/providers";

const limit = 256_000;

export async function POST(request: Request) {
  if (Number(request.headers.get("content-length")) > limit) return errorResponse(413, "body_limit", "The notification is too large.");
  const reader = request.body?.getReader();
  if (!reader) return errorResponse(400, "bad_signature", "The mail notification could not be verified.");
  try {
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.length;
      if (size > limit) {
        await reader.cancel();
        return errorResponse(413, "body_limit", "The notification is too large.");
      }
      chunks.push(chunk.value);
    }
    await receiveFormMail(Buffer.concat(chunks), request.headers);
    return Response.json({ received: true });
  } catch (error) {
    if (error instanceof InvalidInbound) return errorResponse(400, "bad_signature", "The mail notification could not be verified.");
    return errorResponse(502, "mail_unavailable", "The mail notification could not be read yet.");
  }
}

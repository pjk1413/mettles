import { processPaymentWebhook } from "@mettles/core/billing";
import { errorResponse } from "@mettles/core/http";
import { InvalidPaymentSignature } from "@mettles/core/providers";
import { reportError } from "../../../../instrumentation-node";

export async function POST(request: Request): Promise<Response> {
  const signature = request.headers.get("stripe-signature");
  if (!signature) return errorResponse(400, "bad_signature", "The payment signature is invalid.");
  try {
    await processPaymentWebhook(await request.text(), signature);
    return Response.json({ received: true });
  } catch (error) {
    if (error instanceof InvalidPaymentSignature) return errorResponse(400, "bad_signature", error.message);
    reportError(error, "POST");
    return errorResponse(500, "billing_unavailable", "We couldn't read this payment update.");
  }
}

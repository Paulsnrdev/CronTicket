import { getDb } from "@/db";
import { paymentDeps, payoutDeps } from "@/features/payments/deps";
import { handlePaystackEvent, paystackEventSchema } from "@/features/payments/webhook";
import { jsonOk, withErrorHandling } from "@/lib/api-response";
import { env } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { webhookSignatureValid } from "@/lib/paystack";

// Paystack's event callback. Only signed requests are acted on, and even then every payment is
// re-verified with Paystack before tickets are issued, so a forged event can't create any.
// Any error answers 5xx, and Paystack retries.
export const POST = withErrorHandling(async (request, _context, requestId) => {
  const rawBody = await request.text();
  const { PAYSTACK_SECRET_KEY } = env();
  if (!webhookSignatureValid(rawBody, request.headers.get("x-paystack-signature"), PAYSTACK_SECRET_KEY)) {
    logger.warn("Paystack webhook with a bad signature", { requestId });
    throw new AppError("UNAUTHENTICATED", "Invalid signature.");
  }

  const parsed = paystackEventSchema.safeParse(JSON.parse(rawBody));
  if (!parsed.success) throw new AppError("VALIDATION_ERROR", "Unrecognised event.");

  await handlePaystackEvent(getDb(), { ...paymentDeps(), payouts: payoutDeps() }, parsed.data, new Date());
  return jsonOk({ received: true }, requestId);
});

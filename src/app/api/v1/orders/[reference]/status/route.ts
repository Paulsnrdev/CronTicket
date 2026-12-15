import { getDb } from "@/db";
import { getGuestOrderStatus } from "@/features/orders/queries";
import { orderLinkSchema } from "@/features/orders/schemas";
import { jsonOk, withErrorHandling } from "@/lib/api-response";
import { AppError } from "@/lib/errors";
import { rateLimit } from "@/lib/rate-limit";

// The embed polls this while the buyer pays in another tab. Authorised by the order link's key.
// Only reads the database: Paystack is asked by the webhook and the result page, never from here.
export const GET = withErrorHandling(async (request, { params }: RouteContext<"/api/v1/orders/[reference]/status">, requestId) => {
  const link = orderLinkSchema.safeParse({ reference: (await params).reference, key: new URL(request.url).searchParams.get("key") });
  if (!link.success) throw new AppError("NOT_FOUND", "Order not found.");
  // Per order rather than per IP: many buyers can share one mobile network address. The embed
  // asks every few seconds.
  if (!(await rateLimit("order-status", link.data.reference, 40, "1 m"))) {
    throw new AppError("RATE_LIMITED", "Too many checks. Wait a moment and try again.");
  }

  const status = await getGuestOrderStatus(getDb(), link.data.reference, link.data.key);
  if (!status) throw new AppError("NOT_FOUND", "Order not found.");
  return jsonOk({ status }, requestId);
});

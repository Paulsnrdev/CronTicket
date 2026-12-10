import { getDb } from "@/db";
import { getGuestOrder } from "@/features/orders/queries";
import { orderLinkSchema } from "@/features/orders/schemas";
import { renderTicketsPdf } from "@/features/orders/ticket-pdf";
import { withErrorHandling } from "@/lib/api-response";
import { env } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { signTicketToken } from "@/lib/ticket-token";

// Every valid ticket in an order as one PDF, rendered on demand (none are stored). Authorised by
// the order link's key, like the order page.
export const GET = withErrorHandling(async (request, { params }: RouteContext<"/api/v1/orders/[reference]/tickets.pdf">) => {
  const link = orderLinkSchema.safeParse({ reference: (await params).reference, key: new URL(request.url).searchParams.get("key") });
  if (!link.success) throw new AppError("NOT_FOUND", "Order not found.");
  // Rendering is the most expensive thing a guest can trigger.
  if (!(await rateLimit("tickets-pdf", await clientIp(), 20, "10 m"))) {
    throw new AppError("RATE_LIMITED", "Too many downloads. Wait a few minutes and try again.");
  }

  const order = await getGuestOrder(getDb(), link.data.reference, link.data.key);
  if (!order) throw new AppError("NOT_FOUND", "Order not found.");
  // Tickets given to someone else belong in their account, not in this PDF.
  const held = order.tickets.filter((ticket) => ticket.status === "valid" && !ticket.transferred);
  if (order.status !== "paid" || held.length === 0) {
    throw new AppError("CONFLICT", "This order has no valid tickets.");
  }

  const secret = env().TICKET_SIGNING_SECRET;
  const pdf = await renderTicketsPdf({ ...order, tickets: held }, (ticket) => signTicketToken(ticket.id, ticket.tokenVersion, secret));
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="CronTicket-${order.reference}.pdf"`,
      "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer",
    },
  });
});

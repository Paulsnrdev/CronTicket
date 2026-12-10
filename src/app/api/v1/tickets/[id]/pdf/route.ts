import { z } from "zod";

import { getDb } from "@/db";
import { renderTicketsPdf } from "@/features/orders/ticket-pdf";
import { getMyTicket } from "@/features/tickets/queries";
import { withErrorHandling } from "@/lib/api-response";
import { env } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { rateLimit } from "@/lib/rate-limit";
import { signTicketToken } from "@/lib/ticket-token";
import { getCurrentUser } from "@/server/session";

// One ticket as a PDF, for the signed-in user who owns it. Anyone else gets a 404, the same as a
// ticket that doesn't exist.
export const GET = withErrorHandling(async (_request, { params }: RouteContext<"/api/v1/tickets/[id]/pdf">) => {
  const user = await getCurrentUser();
  if (!user) throw new AppError("UNAUTHENTICATED", "Sign in to download your ticket.");
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) throw new AppError("NOT_FOUND", "Ticket not found.");
  if (!(await rateLimit("ticket-pdf", user.id, 30, "10 m"))) {
    throw new AppError("RATE_LIMITED", "Too many downloads. Wait a few minutes and try again.");
  }

  const ticket = await getMyTicket(getDb(), user.id, id.data);
  if (!ticket) throw new AppError("NOT_FOUND", "Ticket not found.");
  if (ticket.status !== "valid") throw new AppError("CONFLICT", "This ticket is no longer valid.");

  const secret = env().TICKET_SIGNING_SECRET;
  const pdf = await renderTicketsPdf(
    { reference: ticket.orderReference, refundPolicy: ticket.refundPolicy, event: ticket.event, tickets: [ticket] },
    (t) => signTicketToken(t.id, t.tokenVersion, secret),
  );
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="CronTicket-${ticket.code}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
});

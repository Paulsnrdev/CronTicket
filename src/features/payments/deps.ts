import "server-only";

import { after } from "next/server";

import { getDb } from "@/db";
import type { PayoutDeps } from "@/features/admin/payouts";
import type { RefundDeps } from "@/features/refunds/service";
import { sendOrderConfirmation, type ConfirmationDeps } from "@/features/orders/confirmation";
import { renderTicketsPdf } from "@/features/orders/ticket-pdf";
import { convertHold, releaseHold } from "@/features/reservations/inventory";
import { sendEmail } from "@/lib/email";
import { env } from "@/lib/env";
import { createPaystack, createPaystackTransfers } from "@/lib/paystack";
import { getRedis } from "@/lib/redis";

// The real services behind fulfilment; tests pass fakes instead.
export function paymentDeps() {
  const { PAYSTACK_SECRET_KEY } = env();
  return {
    paystack: createPaystack(PAYSTACK_SECRET_KEY),
    convertHold: (eventId: string, holdId: string, items: { tierId: string; quantity: number }[]) =>
      convertHold(getRedis(), eventId, holdId, items),
    releaseHold: async (eventId: string, holdId: string) => {
      await releaseHold(getRedis(), eventId, holdId);
    },
    // After the response, so rendering the PDF and calling Resend never delay the buyer's page or
    // Paystack's webhook.
    orderPaid: (orderId: string) => after(() => sendOrderConfirmation(getDb(), confirmationDeps(), orderId, new Date())),
  };
}

// What the ticket email needs: shared by fulfilment and the nightly retry.
export function confirmationDeps(): ConfirmationDeps {
  const { NEXT_PUBLIC_APP_URL, BETTER_AUTH_SECRET, TICKET_SIGNING_SECRET } = env();
  return { send: sendEmail, renderPdf: renderTicketsPdf, appUrl: NEXT_PUBLIC_APP_URL, orderSecret: BETTER_AUTH_SECRET, ticketSecret: TICKET_SIGNING_SECRET };
}

export function payoutDeps(): PayoutDeps {
  const { PAYSTACK_SECRET_KEY, NEXT_PUBLIC_APP_URL } = env();
  return { transfers: createPaystackTransfers(PAYSTACK_SECRET_KEY), send: sendEmail, appUrl: NEXT_PUBLIC_APP_URL };
}

export function refundDeps(): RefundDeps {
  const { PAYSTACK_SECRET_KEY, NEXT_PUBLIC_APP_URL, BETTER_AUTH_SECRET } = env();
  return { paystack: createPaystack(PAYSTACK_SECRET_KEY), send: sendEmail, appUrl: NEXT_PUBLIC_APP_URL, orderSecret: BETTER_AUTH_SECRET };
}

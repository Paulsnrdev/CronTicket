import { CircleAlertIcon, CircleCheckIcon, HourglassIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";

import { PageSkeleton } from "@/components/shared/skeletons";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db";
import { orderPath } from "@/features/orders/access";
import { paymentDeps } from "@/features/payments/deps";
import { fulfilPayment, type FulfilmentOutcome } from "@/features/payments/fulfilment";
import { orderForResult } from "@/features/payments/queries";
import { readHoldCookie } from "@/features/reservations/hold-cookie";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";
import { formatMoney } from "@/lib/money";

export const metadata: Metadata = { title: "Your order", robots: { index: false } };

// Where Paystack sends the buyer back (?reference=<payment>) and where free orders land
// (?order=<order>). Confirms the payment with Paystack itself, the same way the webhook does,
// so the buyer sees their tickets even if the webhook is late.
export default function CheckoutResultPage(props: PageProps<"/checkout/result">) {
  return (
    <div className="mx-auto w-full max-w-xl px-4 py-16 sm:px-6">
      <Suspense fallback={<PageSkeleton />}>
        <Result searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}

async function Result({ searchParams }: Pick<PageProps<"/checkout/result">, "searchParams">) {
  // Talks to Paystack and reads the clock, so it must never be prerendered.
  await connection();
  const params = await searchParams;
  const reference = typeof params.reference === "string" && params.reference.length <= 64 ? params.reference : null;
  const orderReference = typeof params.order === "string" && params.order.length <= 32 ? params.order : null;
  const db = getDb();
  let outcome: FulfilmentOutcome;

  if (reference) {
    outcome = await fulfilPayment(db, paymentDeps(), reference, new Date()).catch((error: unknown) => {
      // Paystack unreachable: the webhook will settle it; tell the buyer to check back.
      logger.error("Result page couldn't confirm a payment", { reference, error: String(error) });
      return "pending" as const;
    });
  } else if (orderReference) {
    outcome = "paid";
  } else {
    notFound();
  }
  if (outcome === "not_found") notFound();

  const order = await orderForResult(db, reference ? { paymentReference: reference } : { orderReference: orderReference ?? "" });
  if (!order || (outcome === "paid" && order.status !== "paid")) notFound();

  // The browser that made the hold is the buyer's: it can retry, and open the tickets straight away.
  // Anyone else with this URL only sees the masked email.
  const isBuyer = (await readHoldCookie()) === order.reservationId;
  const retry = order.status === "pending" && isBuyer;
  const total = formatMoney(order.totalMinor, order.currency);
  const orderLine = (
    <p className="text-sm text-muted-foreground">
      Order <span className="font-mono font-semibold text-foreground">{order.reference}</span> · {order.eventTitle}
    </p>
  );

  switch (outcome) {
    case "paid":
      return (
        <Status icon={<CircleCheckIcon className="size-8 text-primary" aria-hidden />} title="You're going!">
          {orderLine}
          <p>
            {order.ticketCount} {order.ticketCount === 1 ? "ticket is" : "tickets are"} booked. We&apos;ve emailed{" "}
            {order.ticketCount === 1 ? "it" : "them"} to {order.maskedEmail}, with a link to open them any time.
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            {isBuyer && (
              <Button asChild>
                <Link href={orderPath(order.reference, env().BETTER_AUTH_SECRET)}>View your tickets</Link>
              </Button>
            )}
            <Button asChild variant="outline">
              <Link href={`/events/${order.eventSlug}`}>Back to the event</Link>
            </Button>
          </div>
        </Status>
      );
    case "pending":
      return (
        <Status icon={<HourglassIcon className="size-8 text-primary" aria-hidden />} title="Confirming your payment">
          {orderLine}
          <p>This usually takes a few seconds. Your tickets stay held while we wait for the bank.</p>
          <Button asChild>
            <Link href={`/checkout/result?reference=${encodeURIComponent(reference ?? "")}`}>Check again</Link>
          </Button>
        </Status>
      );
    case "failed":
      return (
        <Status icon={<CircleAlertIcon className="size-8 text-destructive" aria-hidden />} title="Payment didn't go through">
          {orderLine}
          <p>No money was taken for this attempt.</p>
          <Button asChild>
            <Link href={retry ? `/checkout/${order.reservationId}` : `/events/${order.eventSlug}`}>
              {retry ? "Try again" : "Choose tickets again"}
            </Link>
          </Button>
        </Status>
      );
    case "refunding":
      // Either this was a second payment for an order already paid, or it came in after the
      // hold ran out and the tickets had sold.
      return order.status === "paid" ? (
        <Status icon={<CircleCheckIcon className="size-8 text-primary" aria-hidden />} title="This order was already paid">
          {orderLine}
          <p>
            Your tickets were booked by an earlier payment, so we&apos;ve started a refund of this extra {total}. Banks can take
            several working days to show it.
          </p>
          <Button asChild variant="outline">
            <Link href={`/events/${order.eventSlug}`}>Back to the event</Link>
          </Button>
        </Status>
      ) : (
        <Status icon={<CircleAlertIcon className="size-8 text-destructive" aria-hidden />} title="We couldn't issue these tickets">
          {orderLine}
          <p>
            Your payment arrived after the tickets were gone, so we&apos;ve started a full refund of {total} to your
            payment method. Banks can take several working days to show it.
          </p>
          <Button asChild variant="outline">
            <Link href={`/events/${order.eventSlug}`}>Back to the event</Link>
          </Button>
        </Status>
      );
    case "review":
      return (
        <Status icon={<HourglassIcon className="size-8 text-primary" aria-hidden />} title="We're checking your payment">
          {orderLine}
          <p>
            Something about this payment needs a manual check before we issue tickets. Keep your order reference; nothing
            more is needed from you right now.
          </p>
        </Status>
      );
  }
}

function Status({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-4 rounded-2xl bg-card p-8 text-center ring-1 ring-foreground/10 sm:p-10">
      <span className="flex size-16 items-center justify-center rounded-full bg-muted">{icon}</span>
      <h1 className="text-3xl font-extrabold text-balance">{title}</h1>
      {children}
    </div>
  );
}

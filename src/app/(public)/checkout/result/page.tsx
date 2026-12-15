import { CircleAlertIcon, CircleCheckIcon, HourglassIcon, type LucideIcon } from "lucide-react";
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
    <div className="mx-auto w-full max-w-2xl px-4 py-14 sm:px-6 sm:py-20">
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
        <Status tone="success" icon={CircleCheckIcon} title="You're going!">
          {orderLine}
          <p>
            {order.ticketCount} {order.ticketCount === 1 ? "ticket is" : "tickets are"} booked. We&apos;ve emailed{" "}
            {order.ticketCount === 1 ? "it" : "them"} to {order.maskedEmail}, with a link to open them any time.
          </p>
          <div className="mt-2 flex flex-wrap justify-center gap-3">
            {isBuyer && (
              <Button asChild size="lg">
                <Link href={orderPath(order.reference, env().BETTER_AUTH_SECRET)}>View your tickets</Link>
              </Button>
            )}
            <Button asChild variant="outline" size="lg">
              <Link href={`/events/${order.eventSlug}`}>Back to the event</Link>
            </Button>
          </div>
        </Status>
      );
    case "pending":
      return (
        <Status tone="pending" icon={HourglassIcon} title="Confirming your payment">
          {orderLine}
          <p>This usually takes a few seconds. Your tickets stay held while we wait for the bank.</p>
          <Button asChild>
            <Link href={`/checkout/result?reference=${encodeURIComponent(reference ?? "")}`}>Check again</Link>
          </Button>
        </Status>
      );
    case "failed":
      return (
        <Status tone="failed" icon={CircleAlertIcon} title="Payment didn't go through">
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
        <Status tone="success" icon={CircleCheckIcon} title="This order was already paid">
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
        <Status tone="failed" icon={CircleAlertIcon} title="We couldn't issue these tickets">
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
        <Status tone="pending" icon={HourglassIcon} title="We're checking your payment">
          {orderLine}
          <p>
            Something about this payment needs a manual check before we issue tickets. Keep your order reference; nothing
            more is needed from you right now.
          </p>
        </Status>
      );
  }
}

const TONES = {
  success: { badge: "bg-success text-success-foreground", label: "Confirmed" },
  pending: { badge: "bg-warning text-warning-foreground", label: "Pending" },
  failed: { badge: "bg-destructive text-destructive-foreground", label: "Not completed" },
} as const;

// One outcome of a payment: a coloured mark with its word (never colour alone), the headline and what to do next.
function Status({ tone, icon: Icon, title, children }: { tone: keyof typeof TONES; icon: LucideIcon; title: string; children: ReactNode }) {
  return (
    <div className="panel flex flex-col items-center gap-5 px-6 py-10 text-center sm:px-10 sm:py-14 [&>p]:max-w-md [&>p]:text-pretty">
      <span className={`flex size-16 items-center justify-center rounded-full ${TONES[tone].badge}`}>
        <Icon className="size-8" aria-hidden />
      </span>
      <p className="eyebrow text-muted-foreground">{TONES[tone].label}</p>
      <h1 className="display -mt-2 text-5xl sm:text-6xl">{title}</h1>
      {children}
    </div>
  );
}

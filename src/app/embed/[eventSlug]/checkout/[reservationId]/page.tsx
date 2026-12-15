import { notFound } from "next/navigation";
import { Suspense } from "react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { getDb } from "@/db";
import { ApplyPromoForm } from "@/features/checkout/components/apply-promo-form";
import { OrderSummary } from "@/features/checkout/components/order-summary";
import { promoCodeSchema } from "@/features/checkout/schemas";
import { quoteCheckout } from "@/features/checkout/service";
import { releaseEmbedAction } from "@/features/embed/actions";
import { EmbedCheckout } from "@/features/embed/components/embed-checkout";
import { OrderDone } from "@/features/embed/components/order-done";
import { embedHoldKeyMatches } from "@/features/embed/hold-key";
import { embedUrl, readTheme } from "@/features/embed/theme";
import { orderAccessKey } from "@/features/orders/access";
import { getReservationOrder } from "@/features/orders/queries";
import { HoldTimer } from "@/features/reservations/components/hold-timer";
import { getReservation } from "@/features/reservations/queries";
import { HOLD_GRACE_MS } from "@/features/reservations/service";
import { env } from "@/lib/env";
import { formatMoney } from "@/lib/money";

export default function EmbedCheckoutPage(props: PageProps<"/embed/[eventSlug]/checkout/[reservationId]">) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full rounded-xl" />}>
      <Checkout params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Checkout({ params, searchParams }: PageProps<"/embed/[eventSlug]/checkout/[reservationId]">) {
  const { eventSlug, reservationId } = await params;
  const query = await searchParams;
  const theme = readTheme(query.theme);
  const holdKey = typeof query.key === "string" ? query.key : "";
  const secret = env().BETTER_AUTH_SECRET;
  // The key in this frame's URL stands in for the site's hold cookie: without it, a plain 404.
  if (!embedHoldKeyMatches(reservationId, holdKey, secret)) notFound();
  const db = getDb();
  const reservation = await getReservation(db, reservationId);
  if (!reservation || reservation.eventSlug !== eventSlug) notFound();

  const eventHref = embedUrl(`/embed/${eventSlug}`, theme);
  const now = new Date();
  const deadline = new Date(reservation.expiresAt.getTime() - HOLD_GRACE_MS);
  if (reservation.status !== "active" || deadline <= now) {
    const order = await getReservationOrder(db, reservation.id);
    if (order?.status === "paid") return <OrderDone reference={order.reference} accessKey={orderAccessKey(order.reference, secret)} />;
    return (
      <div className="flex flex-col items-center gap-3 py-6 text-center">
        <h1 className="text-xl font-bold">This hold has ended</h1>
        <p className="text-sm text-muted-foreground">Your tickets were released. They may still be available.</p>
        <Button asChild>
          <a href={eventHref}>Choose tickets again</a>
        </Button>
      </div>
    );
  }

  const promo = promoCodeSchema.safeParse(query.promo);
  const promoCode = promo.success && promo.data ? promo.data : undefined;
  const quote = await quoteCheckout(db, reservation, promoCode, now);
  const appliedCode = quote.promoCodeId ? promoCode : undefined;
  const total = quote.price.totalMinor;
  const keep: Record<string, string> = theme === "auto" ? { key: holdKey } : { key: holdKey, theme };

  return (
    <>
      <h1 className="sr-only">Checkout</h1>
      <HoldTimer deadline={deadline.toISOString()} />
      <OrderSummary reservation={reservation} quote={quote} appliedCode={appliedCode} />
      <ApplyPromoForm path={`/embed/${eventSlug}/checkout/${reservation.id}`} keep={keep} appliedCode={appliedCode} error={quote.promoError} />
      <section aria-labelledby="buyer-heading" className="flex flex-col gap-4">
        <h2 id="buyer-heading" className="text-lg font-bold">
          Your details
        </h2>
        <EmbedCheckout
          reservationId={reservation.id}
          holdKey={holdKey}
          promoCode={appliedCode ?? null}
          payLabel={total === 0 ? "Get free tickets" : `Pay ${formatMoney(total, reservation.currency)}`}
          free={total === 0}
          eventHref={eventHref}
        />
      </section>
      <form action={releaseEmbedAction.bind(null, reservation.id, holdKey, theme)}>
        <Button type="submit" variant="ghost" className="w-full">
          Cancel and release these tickets
        </Button>
      </form>
    </>
  );
}

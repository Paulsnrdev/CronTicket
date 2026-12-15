import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { PageSkeleton } from "@/components/shared/skeletons";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db";
import { getSavedPhone } from "@/features/account/queries";
import { ApplyPromoForm } from "@/features/checkout/components/apply-promo-form";
import { CheckoutForm } from "@/features/checkout/components/checkout-form";
import { OrderSummary } from "@/features/checkout/components/order-summary";
import { promoCodeSchema } from "@/features/checkout/schemas";
import { quoteCheckout } from "@/features/checkout/service";
import { releaseAction } from "@/features/reservations/actions";
import { HoldTimer } from "@/features/reservations/components/hold-timer";
import { readHoldCookie } from "@/features/reservations/hold-cookie";
import { getReservation } from "@/features/reservations/queries";
import { HOLD_GRACE_MS } from "@/features/reservations/service";
import { formatMoney } from "@/lib/money";
import { getCurrentUser } from "@/server/session";

export const metadata: Metadata = { title: "Checkout", robots: { index: false } };

// Reads the hold cookie, so it renders per request behind its own boundary.
export default function CheckoutPage(props: PageProps<"/checkout/[reservationId]">) {
  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6">
      <Suspense fallback={<PageSkeleton />}>
        <Checkout params={props.params} searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}

async function Checkout({ params, searchParams }: PageProps<"/checkout/[reservationId]">) {
  const { reservationId } = await params;
  // Only the browser that made the hold can open it; anyone else gets a plain 404.
  if ((await readHoldCookie()) !== reservationId) notFound();
  const db = getDb();
  const reservation = await getReservation(db, reservationId);
  if (!reservation) notFound();

  const now = new Date();
  const deadline = new Date(reservation.expiresAt.getTime() - HOLD_GRACE_MS);
  if (reservation.status !== "active" || deadline <= now) {
    return (
      <div className="mx-auto flex max-w-xl flex-col items-center gap-4 text-center">
        <h1 className="text-3xl font-bold">This hold has ended</h1>
        <p className="text-muted-foreground">Your tickets were released. They may still be available.</p>
        <Button asChild size="lg">
          <Link href={`/events/${reservation.eventSlug}`}>Choose tickets again</Link>
        </Button>
      </div>
    );
  }

  const promo = promoCodeSchema.safeParse((await searchParams).promo);
  const promoCode = promo.success && promo.data ? promo.data : undefined;
  const [quote, user] = await Promise.all([quoteCheckout(db, reservation, promoCode, now), getCurrentUser()]);
  const phone = user ? await getSavedPhone(db, user.id) : null;
  const appliedCode = quote.promoCodeId ? promoCode : undefined;
  const total = formatMoney(quote.price.totalMinor, reservation.currency);

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-3xl font-bold">Checkout</h1>
      <div className="grid gap-8 lg:grid-cols-5">
        <div className="flex flex-col gap-6 lg:col-span-3">
          <HoldTimer deadline={deadline.toISOString()} />
          <section aria-labelledby="buyer-heading" className="flex flex-col gap-4">
            <h2 id="buyer-heading" className="text-xl font-bold">
              Your details
            </h2>
            <CheckoutForm
              reservationId={reservation.id}
              promoCode={appliedCode ?? null}
              payLabel={quote.price.totalMinor === 0 ? "Get free tickets" : `Pay ${total}`}
              free={quote.price.totalMinor === 0}
              defaults={{ buyerName: user?.name ?? "", buyerEmail: user?.email ?? "", buyerPhone: phone ?? "" }}
            />
          </section>
        </div>

        <aside className="flex flex-col gap-4 lg:col-span-2">
          <OrderSummary reservation={reservation} quote={quote} appliedCode={appliedCode} />
          <ApplyPromoForm path={`/checkout/${reservation.id}`} appliedCode={appliedCode} error={quote.promoError} />
          <form action={releaseAction.bind(null, reservation.id)}>
            <Button type="submit" variant="ghost" className="w-full">
              Cancel and release these tickets
            </Button>
          </form>
        </aside>
      </div>
    </div>
  );
}

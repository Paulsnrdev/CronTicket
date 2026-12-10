import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { PageSkeleton } from "@/components/shared/skeletons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getDb } from "@/db";
import { getSavedPhone } from "@/features/account/queries";
import { CheckoutForm } from "@/features/checkout/components/checkout-form";
import { REFUND_POLICIES } from "@/features/checkout/refund-policy";
import { promoCodeSchema } from "@/features/checkout/schemas";
import { quoteCheckout, type Quote } from "@/features/checkout/service";
import { releaseAction } from "@/features/reservations/actions";
import { HoldTimer } from "@/features/reservations/components/hold-timer";
import { readHoldCookie } from "@/features/reservations/hold-cookie";
import { getReservation, type HeldReservation } from "@/features/reservations/queries";
import { HOLD_GRACE_MS } from "@/features/reservations/service";
import { formatEventRange } from "@/lib/dates";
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
          <PromoForm reservationId={reservation.id} appliedCode={appliedCode} error={quote.promoError} />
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

function OrderSummary({ reservation, quote, appliedCode }: { reservation: HeldReservation; quote: Quote; appliedCode?: string }) {
  const money = (minor: number) => formatMoney(minor, reservation.currency);
  const where = reservation.format === "online" ? "Online" : `${reservation.venueName}, ${reservation.city}`;
  const { price } = quote;

  return (
    <section aria-labelledby="summary-heading" className="flex flex-col gap-4 rounded-xl bg-card p-5 ring-1 ring-foreground/10">
      <div>
        <h2 id="summary-heading" className="text-lg font-bold">
          {reservation.eventTitle}
        </h2>
        <p className="text-sm text-muted-foreground">
          {formatEventRange(reservation.startsAt, reservation.endsAt, reservation.timezone)} · {where}
        </p>
      </div>
      <ul className="flex flex-col gap-2 border-t pt-4 text-sm">
        {reservation.lines.map((line) => (
          <li key={line.tierId} className="flex justify-between gap-4">
            <span>
              {line.quantity} × {line.name}
              {line.ticketsPerUnit > 1 && (
                <span className="text-muted-foreground"> ({line.quantity * line.ticketsPerUnit} tickets)</span>
              )}
            </span>
            <span>{line.unitPriceMinor === 0 ? "Free" : money(line.unitPriceMinor * line.quantity)}</span>
          </li>
        ))}
      </ul>
      <dl className="flex flex-col gap-2 border-t pt-4 text-sm">
        <div className="flex justify-between">
          <dt>Subtotal</dt>
          <dd>{money(price.subtotalMinor)}</dd>
        </div>
        {price.discountMinor > 0 && (
          <div className="flex justify-between">
            <dt>Discount ({appliedCode})</dt>
            <dd>−{money(price.discountMinor)}</dd>
          </div>
        )}
        {price.serviceFeeMinor > 0 && (
          <div className="flex justify-between">
            <dt>Service fee</dt>
            <dd>{money(price.serviceFeeMinor)}</dd>
          </div>
        )}
        {price.processingFeeMinor > 0 && (
          <div className="flex justify-between">
            <dt>Payment processing</dt>
            <dd>{money(price.processingFeeMinor)}</dd>
          </div>
        )}
        <div className="flex justify-between border-t pt-2 text-base font-bold">
          <dt>Total</dt>
          <dd>{price.totalMinor === 0 ? "Free" : money(price.totalMinor)}</dd>
        </div>
      </dl>
      {/* Shown before paying, because it's what the buyer agrees to. */}
      <div className="flex flex-col gap-1 border-t pt-4 text-sm">
        {reservation.minAge && <p className="font-semibold">{reservation.minAge}+ only. You may be asked for ID at the door.</p>}
        <p>
          <span className="font-semibold">{REFUND_POLICIES[reservation.refundPolicy].title}.</span>{" "}
          <span className="text-muted-foreground">{REFUND_POLICIES[reservation.refundPolicy].detail}</span>{" "}
          <Link href="/refund-policy" target="_blank" className="font-medium text-primary hover:underline">
            Refund policy
          </Link>
        </p>
      </div>
    </section>
  );
}

// A GET form: applying a code just reloads this page with ?promo=, and the server re-prices.
function PromoForm({ reservationId, appliedCode, error }: { reservationId: string; appliedCode?: string; error: string | null }) {
  if (appliedCode) {
    return (
      <p className="flex items-center justify-between gap-2 text-sm">
        <span>
          Promo code <span className="font-semibold">{appliedCode}</span> applied
        </span>
        <Link href={`/checkout/${reservationId}`} className="font-medium text-primary hover:underline">
          Remove
        </Link>
      </p>
    );
  }

  return (
    <Form action={`/checkout/${reservationId}`} className="flex flex-col gap-2">
      <label htmlFor="promo" className="text-sm font-medium">
        Promo code
      </label>
      <div className="flex gap-2">
        <Input
          id="promo"
          name="promo"
          autoComplete="off"
          autoCapitalize="characters"
          maxLength={32}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? "promo-error" : undefined}
          className="h-10"
        />
        <Button type="submit" variant="outline" className="h-10">
          Apply
        </Button>
      </div>
      {error && (
        <p id="promo-error" role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </Form>
  );
}

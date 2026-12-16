import { ArrowLeftIcon, CheckIcon, TimerOffIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { cn } from "cn";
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
      <div className="mx-auto flex max-w-xl flex-col items-center gap-4 rounded-2xl bg-card p-8 text-center ring-1 ring-foreground/10">
        <span className="flex size-14 items-center justify-center rounded-full bg-muted">
          <TimerOffIcon className="size-7 text-primary" aria-hidden />
        </span>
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

  const free = quote.price.totalMinor === 0;

  return (
    <div className="flex flex-col gap-6">
      <Link
        href={`/events/${reservation.eventSlug}`}
        className="flex items-center gap-1.5 self-start text-sm font-medium text-muted-foreground hover:text-foreground"
      >
        <ArrowLeftIcon className="size-4" aria-hidden />
        Back to event
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-bold">Checkout</h1>
        <CheckoutSteps free={free} />
      </div>
      <HoldTimer deadline={deadline.toISOString()} />

      {/* Phones see what they're buying first; desktop keeps it beside the form. */}
      <div className="grid gap-6 lg:grid-cols-5 lg:gap-8">
        <aside className="flex flex-col gap-3 lg:sticky lg:top-22 lg:col-span-2 lg:col-start-4 lg:row-start-1 lg:self-start">
          <OrderSummary reservation={reservation} quote={quote} appliedCode={appliedCode} />
          <ApplyPromoForm path={`/checkout/${reservation.id}`} appliedCode={appliedCode} error={quote.promoError} />
        </aside>

        <div className="flex flex-col gap-3 lg:col-span-3 lg:row-start-1">
          <section aria-labelledby="buyer-heading" className="flex flex-col gap-5 rounded-2xl bg-card p-5 ring-1 ring-foreground/10 sm:p-6">
            <h2 id="buyer-heading" className="text-xl font-bold">
              Your details
            </h2>
            <CheckoutForm
              reservationId={reservation.id}
              promoCode={appliedCode ?? null}
              payLabel={free ? "Get free tickets" : `Pay ${total}`}
              free={free}
              defaults={{ buyerName: user?.name ?? "", buyerEmail: user?.email ?? "", buyerPhone: phone ?? "" }}
            />
          </section>
          <form action={releaseAction.bind(null, reservation.id)} className="self-center">
            <Button type="submit" variant="ghost" size="sm" className="text-muted-foreground">
              Cancel and release these tickets
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}

// Picking tickets is behind the buyer; this page is step two.
function CheckoutSteps({ free }: { free: boolean }) {
  const steps = ["Tickets", "Your details", free ? "Confirm" : "Payment"];
  return (
    <ol aria-label="Checkout progress" className="flex items-center gap-2 text-sm">
      {steps.map((step, index) => (
        <li key={step} className="flex items-center gap-2" aria-current={index === 1 ? "step" : undefined}>
          <span
            className={cn(
              "flex size-6 items-center justify-center rounded-full text-xs font-bold",
              index === 0 && "bg-foreground text-background",
              index === 1 && "bg-primary text-primary-foreground",
              index === 2 && "bg-muted text-muted-foreground",
            )}
          >
            {index === 0 ? <CheckIcon className="size-3.5" aria-label="Done:" /> : index + 1}
          </span>
          <span className={cn("font-medium", index !== 1 && "sr-only sm:not-sr-only", index === 2 && "text-muted-foreground")}>{step}</span>
          {index < steps.length - 1 && <span className="h-px w-4 bg-border sm:w-6" aria-hidden />}
        </li>
      ))}
    </ol>
  );
}

import { CheckIcon, TimerOffIcon } from "lucide-react";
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
import { cn } from "@/lib/utils";
import { getCurrentUser } from "@/server/session";

export const metadata: Metadata = { title: "Checkout", robots: { index: false } };

// Reads the hold cookie, so it renders per request behind its own boundary.
export default function CheckoutPage(props: PageProps<"/checkout/[reservationId]">) {
  return (
    <div className="page-container py-8 sm:py-12">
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
      <div className="mx-auto flex max-w-xl flex-col items-center gap-5 py-10 text-center">
        <span className="flex size-14 items-center justify-center rounded-full bg-warning/15 text-foreground">
          <TimerOffIcon className="size-6" aria-hidden />
        </span>
        <h1 className="display text-5xl">This hold has ended</h1>
        <p className="text-muted-foreground">Your tickets were released so others could buy them. They may still be available.</p>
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
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-5">
        <CheckoutSteps free={quote.price.totalMinor === 0} />
        <h1 className="display text-5xl sm:text-6xl">Checkout</h1>
      </div>
      <div className="sticky top-16 z-20 -mx-4 bg-background px-4 py-2 sm:mx-0 sm:px-0 lg:static lg:p-0">
        <HoldTimer deadline={deadline.toISOString()} />
      </div>
      <div className="grid gap-8 lg:grid-cols-12 lg:gap-10">
        <aside className="flex flex-col gap-4 lg:order-2 lg:col-span-5">
          <div className="flex flex-col gap-4 lg:sticky lg:top-24">
            <OrderSummary reservation={reservation} quote={quote} appliedCode={appliedCode} />
            <div className="panel p-5">
              <ApplyPromoForm path={`/checkout/${reservation.id}`} appliedCode={appliedCode} error={quote.promoError} />
            </div>
            <form action={releaseAction.bind(null, reservation.id)}>
              <Button type="submit" variant="ghost" className="w-full text-muted-foreground">
                Cancel and release these tickets
              </Button>
            </form>
          </div>
        </aside>

        <div className="flex flex-col gap-6 lg:order-1 lg:col-span-7">
          <section aria-labelledby="buyer-heading" className="panel flex flex-col gap-6 p-5 sm:p-8">
            <div className="flex flex-col gap-1">
              <h2 id="buyer-heading" className="text-xl font-semibold">
                Your details
              </h2>
              <p className="text-sm text-muted-foreground">
                {user ? "We've filled in what we know. Check it's right." : "No account needed. We'll send your tickets to this email."}
              </p>
            </div>
            <CheckoutForm
              reservationId={reservation.id}
              promoCode={appliedCode ?? null}
              payLabel={quote.price.totalMinor === 0 ? "Get free tickets" : `Pay ${total}`}
              free={quote.price.totalMinor === 0}
              defaults={{ buyerName: user?.name ?? "", buyerEmail: user?.email ?? "", buyerPhone: phone ?? "" }}
            />
          </section>
        </div>
      </div>
    </div>
  );
}

// Where the buyer is: tickets chosen, details now, then Paystack (or straight to the tickets if free).
function CheckoutSteps({ free }: { free: boolean }) {
  const steps = ["Tickets", "Your details", free ? "Confirmation" : "Payment"];
  return (
    <ol className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm" aria-label="Checkout steps">
      {steps.map((step, i) => (
        <li key={step} className="flex items-center gap-3" aria-current={i === 1 ? "step" : undefined}>
          <span className={cn("flex items-center gap-2", i === 1 ? "font-semibold" : "text-muted-foreground")}>
            <span
              className={cn(
                "flex size-6 items-center justify-center rounded-full text-xs font-semibold",
                i === 0 && "bg-foreground text-background",
                i === 1 && "bg-primary text-primary-foreground",
                i === 2 && "border border-foreground/20",
              )}
            >
              {i === 0 ? <CheckIcon className="size-3.5" aria-label="Done" /> : i + 1}
            </span>
            {step}
          </span>
          {i < steps.length - 1 && <span className="h-px w-6 bg-foreground/20" aria-hidden />}
        </li>
      ))}
    </ol>
  );
}

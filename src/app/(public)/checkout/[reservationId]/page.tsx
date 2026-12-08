import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { PageSkeleton } from "@/components/shared/skeletons";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db";
import { releaseAction } from "@/features/reservations/actions";
import { HoldTimer } from "@/features/reservations/components/hold-timer";
import { readHoldCookie } from "@/features/reservations/hold-cookie";
import { getReservation } from "@/features/reservations/queries";
import { HOLD_GRACE_MS } from "@/features/reservations/service";
import { formatEventRange } from "@/lib/dates";
import { formatMoney } from "@/lib/money";

export const metadata: Metadata = { title: "Checkout", robots: { index: false } };

// Reads the hold cookie, so it renders per request behind its own boundary.
export default function CheckoutPage(props: PageProps<"/checkout/[reservationId]">) {
  return (
    <div className="mx-auto w-full max-w-xl px-4 py-10 sm:px-6">
      <Suspense fallback={<PageSkeleton />}>
        <Checkout params={props.params} />
      </Suspense>
    </div>
  );
}

async function Checkout({ params }: Pick<PageProps<"/checkout/[reservationId]">, "params">) {
  const { reservationId } = await params;
  // Only the browser that made the hold can open it; anyone else gets a plain 404.
  if ((await readHoldCookie()) !== reservationId) notFound();
  const reservation = await getReservation(getDb(), reservationId);
  if (!reservation) notFound();

  const where = reservation.format === "online" ? "Online" : `${reservation.venueName}, ${reservation.city}`;
  const deadline = new Date(reservation.expiresAt.getTime() - HOLD_GRACE_MS);
  const held = reservation.status === "active" && deadline > new Date();
  const subtotal = reservation.lines.reduce((sum, line) => sum + line.unitPriceMinor * line.quantity, 0);

  if (!held) {
    return (
      <div className="flex flex-col items-center gap-4 text-center">
        <h1 className="text-3xl font-bold">This hold has ended</h1>
        <p className="text-muted-foreground">Your tickets were released. They may still be available.</p>
        <Button asChild size="lg">
          <Link href={`/events/${reservation.eventSlug}`}>Choose tickets again</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-3xl font-bold">Checkout</h1>
      <HoldTimer deadline={deadline.toISOString()} />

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
              <span>{line.unitPriceMinor === 0 ? "Free" : formatMoney(line.unitPriceMinor * line.quantity, reservation.currency)}</span>
            </li>
          ))}
        </ul>
        <p className="flex justify-between border-t pt-4 font-semibold">
          <span>Subtotal</span>
          <span>{subtotal === 0 ? "Free" : formatMoney(subtotal, reservation.currency)}</span>
        </p>
      </section>

      <form action={releaseAction.bind(null, reservation.id)}>
        <Button type="submit" variant="ghost" className="w-full">
          Cancel and release these tickets
        </Button>
      </form>
    </div>
  );
}

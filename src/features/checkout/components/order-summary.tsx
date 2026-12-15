import Link from "next/link";

import { REFUND_POLICIES } from "@/features/checkout/refund-policy";
import type { Quote } from "@/features/checkout/service";
import type { HeldReservation } from "@/features/reservations/queries";
import { formatEventRange } from "@/lib/dates";
import { formatMoney } from "@/lib/money";

// What the buyer is paying for, shown beside both checkouts (the site's and the embed's).
export function OrderSummary({ reservation, quote, appliedCode }: { reservation: HeldReservation; quote: Quote; appliedCode?: string }) {
  const money = (minor: number) => formatMoney(minor, reservation.currency);
  const where = reservation.format === "online" ? "Online" : `${reservation.venueName}, ${reservation.city}`;
  const { price } = quote;

  return (
    <section aria-labelledby="summary-heading" className="panel flex flex-col gap-5 p-5 sm:p-6">
      <div className="flex flex-col gap-1.5">
        <p className="eyebrow text-muted-foreground">Order summary</p>
        <h2 id="summary-heading" className="text-lg leading-snug font-semibold">
          {reservation.eventTitle}
        </h2>
        <p className="text-sm text-muted-foreground">
          {formatEventRange(reservation.startsAt, reservation.endsAt, reservation.timezone)} · {where}
        </p>
      </div>
      <ul className="flex flex-col gap-2.5 border-t pt-5 text-sm">
        {reservation.lines.map((line) => (
          <li key={line.tierId} className="flex justify-between gap-4">
            <span>
              {line.quantity} × {line.name}
              {line.ticketsPerUnit > 1 && (
                <span className="text-muted-foreground"> ({line.quantity * line.ticketsPerUnit} tickets)</span>
              )}
            </span>
            <span className="tabular-nums">{line.unitPriceMinor === 0 ? "Free" : money(line.unitPriceMinor * line.quantity)}</span>
          </li>
        ))}
      </ul>
      <dl className="flex flex-col gap-2.5 border-t pt-5 text-sm tabular-nums [&_dt]:text-muted-foreground">
        <div className="flex justify-between">
          <dt>Subtotal</dt>
          <dd>{money(price.subtotalMinor)}</dd>
        </div>
        {price.discountMinor > 0 && (
          <div className="flex justify-between">
            <dt>Discount ({appliedCode})</dt>
            <dd className="text-success">−{money(price.discountMinor)}</dd>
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
        <div className="mt-1 flex items-baseline justify-between border-t pt-4">
          <dt className="text-base font-semibold text-foreground!">Total to pay</dt>
          <dd className="text-2xl font-semibold tracking-tight">{price.totalMinor === 0 ? "Free" : money(price.totalMinor)}</dd>
        </div>
      </dl>
      {/* Shown before paying, because it's what the buyer agrees to. */}
      <div className="flex flex-col gap-2 rounded-md bg-muted/60 p-4 text-sm">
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

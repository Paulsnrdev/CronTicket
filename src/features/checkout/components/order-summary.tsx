import { IdCardIcon, ReceiptTextIcon } from "lucide-react";
import Link from "next/link";

import { DateTile } from "@/components/shared/date-tile";
import { REFUND_POLICIES } from "@/features/checkout/refund-policy";
import type { Quote } from "@/features/checkout/service";
import type { HeldReservation } from "@/features/reservations/queries";
import { formatEventRange } from "@/lib/dates";
import { formatMoney } from "@/lib/money";

// What the buyer is paying for, shown beside both checkouts (the site's and the embed's).
export function OrderSummary({ reservation, quote, appliedCode }: { reservation: HeldReservation; quote: Quote; appliedCode?: string }) {
  const money = (minor: number) => formatMoney(minor, reservation.currency);
  const where = reservation.format === "online" ? "Online" : `${reservation.venueName}, ${reservation.city}`;
  const refund = REFUND_POLICIES[reservation.refundPolicy];
  const { price } = quote;

  return (
    <section aria-labelledby="summary-heading" className="flex flex-col gap-5 rounded-2xl bg-card p-5 ring-1 ring-foreground/10">
      <div className="flex items-start gap-3">
        <DateTile date={reservation.startsAt} timeZone={reservation.timezone} />
        <div className="flex min-w-0 flex-col">
          <h2 id="summary-heading" className="font-bold text-balance">
            {reservation.eventTitle}
          </h2>
          <p className="text-sm text-muted-foreground">
            {formatEventRange(reservation.startsAt, reservation.endsAt, reservation.timezone)} · {where}
          </p>
        </div>
      </div>

      <ul className="flex flex-col gap-3 border-t pt-4 text-sm">
        {reservation.lines.map((line) => (
          <li key={line.tierId} className="flex justify-between gap-4">
            <span className="flex flex-col">
              <span className="font-semibold">{line.name}</span>
              <span className="text-muted-foreground">
                {line.quantity} × {line.unitPriceMinor === 0 ? "Free" : money(line.unitPriceMinor)}
                {line.ticketsPerUnit > 1 && ` · ${line.quantity * line.ticketsPerUnit} tickets`}
              </span>
            </span>
            <span className="font-medium">{line.unitPriceMinor === 0 ? "Free" : money(line.unitPriceMinor * line.quantity)}</span>
          </li>
        ))}
      </ul>

      <dl className="flex flex-col gap-2 border-t pt-4 text-sm">
        <div className="flex justify-between">
          <dt className="text-muted-foreground">Subtotal</dt>
          <dd>{money(price.subtotalMinor)}</dd>
        </div>
        {price.discountMinor > 0 && (
          <div className="flex justify-between">
            <dt className="text-muted-foreground">Discount ({appliedCode})</dt>
            <dd className="font-medium">−{money(price.discountMinor)}</dd>
          </div>
        )}
        {price.serviceFeeMinor > 0 && (
          <div className="flex justify-between">
            <dt className="text-muted-foreground">Service fee</dt>
            <dd>{money(price.serviceFeeMinor)}</dd>
          </div>
        )}
        {price.processingFeeMinor > 0 && (
          <div className="flex justify-between">
            <dt className="text-muted-foreground">Payment processing</dt>
            <dd>{money(price.processingFeeMinor)}</dd>
          </div>
        )}
        <div className="mt-2 flex items-baseline justify-between border-t pt-4">
          <dt className="font-semibold">Total</dt>
          <dd className="text-2xl font-extrabold">{price.totalMinor === 0 ? "Free" : money(price.totalMinor)}</dd>
        </div>
      </dl>

      {/* Shown before paying, because it's what the buyer agrees to. */}
      <ul className="flex flex-col gap-3 border-t pt-4 text-sm">
        {reservation.minAge && (
          <li className="flex gap-2">
            <IdCardIcon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
            <span className="font-semibold">{reservation.minAge}+ only. You may be asked for ID at the door.</span>
          </li>
        )}
        <li className="flex gap-2">
          <ReceiptTextIcon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
          <span>
            <span className="font-semibold">{refund.title}.</span>{" "}
            <span className="text-muted-foreground">{refund.detail}</span>{" "}
            <Link href="/refund-policy" target="_blank" className="font-medium text-primary hover:underline">
              Refund policy
            </Link>
          </span>
        </li>
      </ul>
    </section>
  );
}

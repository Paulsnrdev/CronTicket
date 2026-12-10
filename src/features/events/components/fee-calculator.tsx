"use client";

import { useId, useState } from "react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { priceOrder, type FeeBearer } from "@/features/checkout/pricing";
import type { FeeSettings } from "@/features/checkout/settings";
import { formatMoney, nairaToKobo } from "@/lib/money";

// What one ticket at an example price costs the buyer and pays the organizer, worked out by the
// same function checkout uses, so the preview can't drift from what buyers are charged.
export function FeeCalculator({ settings, feeBearer }: { settings: FeeSettings; feeBearer: FeeBearer }) {
  const id = useId();
  const [naira, setNaira] = useState("10000");
  const amount = Number(naira);
  const valid = Number.isFinite(amount) && amount > 0 && amount <= 10_000_000;
  const price = valid
    ? priceOrder({
        lines: [{ tierId: "example", unitPriceMinor: nairaToKobo(amount), quantity: 1 }],
        discountMinor: 0,
        commissionBps: settings.commissionBps,
        commissionFlatMinor: settings.commissionFlatMinor,
        feeBearer,
        schedule: settings.schedule,
      })
    : null;

  return (
    <div className="flex flex-col gap-3 rounded-lg bg-muted/50 p-4 text-sm">
      <div className="flex flex-wrap items-center gap-3">
        <Label htmlFor={id}>Example ticket price (₦)</Label>
        <Input
          id={id}
          type="number"
          inputMode="numeric"
          min={1}
          value={naira}
          onChange={(event) => setNaira(event.target.value)}
          className="h-9 w-32 bg-background"
        />
      </div>
      {price ? (
        <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1" aria-live="polite">
          <dt className="text-muted-foreground">CronTicket fee ({settings.commissionBps / 100}% + {formatMoney(settings.commissionFlatMinor)})</dt>
          <dd className="text-right">{formatMoney(price.commissionMinor)}</dd>
          <dt className="text-muted-foreground">Payment processing (paid by the buyer, at cost)</dt>
          <dd className="text-right">{formatMoney(price.processingFeeMinor)}</dd>
          <dt className="font-medium">Buyer pays</dt>
          <dd className="text-right font-medium">{formatMoney(price.totalMinor)}</dd>
          <dt className="font-medium">You receive</dt>
          <dd className="text-right font-medium">{formatMoney(price.organizerMinor)}</dd>
        </dl>
      ) : (
        <p className="text-muted-foreground">Enter a price to see the fees.</p>
      )}
    </div>
  );
}

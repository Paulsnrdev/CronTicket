"use client";

import { LockIcon, UsersIcon } from "lucide-react";
import { cn } from "cn";
import { useActionState, useState } from "react";

import { FormAlert } from "@/components/shared/form-alert";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import type { TierStatus } from "@/features/discovery/badges";
import { formatMoney } from "@/lib/money";

import { reserveAction } from "../actions";

export type PickerTier = {
  id: string;
  name: string;
  description: string | null;
  priceMinor: number;
  ticketsPerUnit: number;
  presale: boolean;
  status: TierStatus;
  statusLabel: string;
  // Quantities offered in the select; empty when the tier can't be bought right now.
  choices: number[];
};

const STATUS_STYLES: Record<TierStatus, string> = {
  "on-sale": "text-muted-foreground",
  "few-left": "font-semibold text-primary",
  "sold-out": "font-semibold text-destructive",
  "not-started": "text-muted-foreground",
  ended: "text-muted-foreground",
};

// "open" takes orders; "loading" is the placeholder shown until live availability arrives;
// "closed" is a cancelled or past event, where only the prices are listed.
type PickerState = "open" | "loading" | "closed";

// Native selects inside a plain form: it posts to the server action even before JavaScript has
// loaded, which matters on slow connections. The running total is a nicety on top.
export function TicketPicker({
  eventId,
  currency,
  tiers,
  state,
}: {
  eventId: string;
  currency: string;
  tiers: PickerTier[];
  state: PickerState;
}) {
  const [result, formAction, pending] = useActionState(reserveAction, null);
  const [selected, setSelected] = useState<Record<string, number>>({});
  const count = tiers.reduce((sum, t) => sum + (selected[t.id] ?? 0), 0);
  const subtotal = tiers.reduce((sum, t) => sum + t.priceMinor * (selected[t.id] ?? 0), 0);
  const presaleOnSale = state !== "closed" && tiers.some((t) => t.presale && t.choices.length > 0);
  const presaleChosen = tiers.some((t) => t.presale && (selected[t.id] ?? 0) > 0);

  return (
    <form
      action={formAction}
      onChange={(e) => {
        const quantities = Object.fromEntries(
          tiers.map((t) => [t.id, Number(new FormData(e.currentTarget).get(`qty:${t.id}`) ?? 0)]),
        );
        setSelected(quantities);
      }}
      className="mt-4 flex flex-col gap-5"
    >
      <input type="hidden" name="eventId" value={eventId} />
      <ul className="flex flex-col divide-y">
        {tiers.map((tier) => (
          <li key={tier.id} className="flex items-start justify-between gap-4 py-3 first:pt-0 last:pb-0">
            <div className="flex min-w-0 flex-col gap-1">
              <span className="font-semibold">{tier.name}</span>
              <span className="font-semibold">{tier.priceMinor === 0 ? "Free" : formatMoney(tier.priceMinor, currency)}</span>
              {tier.description && <p className="text-sm text-muted-foreground">{tier.description}</p>}
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                <span className={cn(STATUS_STYLES[tier.status])}>{tier.statusLabel}</span>
                {tier.ticketsPerUnit > 1 && (
                  <span className="flex items-center gap-1 text-muted-foreground">
                    <UsersIcon className="size-3" aria-hidden />
                    Admits {tier.ticketsPerUnit}
                  </span>
                )}
                {tier.presale && (
                  <span className="flex items-center gap-1 text-muted-foreground">
                    <LockIcon className="size-3" aria-hidden />
                    Presale code needed
                  </span>
                )}
              </div>
            </div>
            {state !== "closed" && tier.choices.length > 0 && (
              <select
                name={`qty:${tier.id}`}
                defaultValue="0"
                disabled={state === "loading"}
                aria-label={`Number of ${tier.name}`}
                className="h-10 shrink-0 rounded-lg border border-input bg-background px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50"
              >
                <option value="0">0</option>
                {tier.choices.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            )}
          </li>
        ))}
      </ul>

      {state !== "closed" && (
        <>
          {presaleOnSale && (
            <Field>
              <FieldLabel htmlFor="presale-code">Presale code</FieldLabel>
              <Input
                id="presale-code"
                name="presaleCode"
                autoComplete="off"
                autoCapitalize="characters"
                maxLength={64}
                required={presaleChosen}
                className="h-10"
              />
            </Field>
          )}

          <FormAlert message={result && !result.ok ? result.error.message : null} />

          <div className="flex flex-col gap-2">
            {/* Announced as the buyer changes quantities. */}
            <p className="flex min-h-5 justify-between text-sm" aria-live="polite">
              {count > 0 && (
                <>
                  <span>
                    {count} {count === 1 ? "item" : "items"}
                  </span>
                  <span className="font-semibold">{subtotal === 0 ? "Free" : formatMoney(subtotal, currency)}</span>
                </>
              )}
            </p>
            <Button type="submit" size="lg" className="h-11" disabled={pending || state === "loading"}>
              {pending ? "Holding your tickets…" : "Get tickets"}
            </Button>
            <p className="text-center text-xs text-muted-foreground">
              {subtotal > 0 ? "Booking fee shown at checkout. " : ""}Tickets are held for 10 minutes while you check out.
            </p>
          </div>
        </>
      )}
    </form>
  );
}

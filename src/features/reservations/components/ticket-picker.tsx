"use client";

import { LockIcon, MinusIcon, PlusIcon, UsersIcon } from "lucide-react";
import { cn } from "cn";
import { useActionState, useState } from "react";

import { FormAlert } from "@/components/shared/form-alert";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import type { TierStatus } from "@/features/discovery/badges";
import { formatMoney } from "@/lib/money";
import type { Result } from "@/lib/result";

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
  // Quantities the stepper moves through after 0, ascending; empty when the tier can't be bought
  // right now.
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

// The event page holds tickets with reserveAction; the embed passes its own.
export type ReserveAction = (previous: Result<null> | null, formData: FormData) => Promise<Result<null>>;

// − / + steppers over each tier's allowed quantities, so nothing outside them (a negative number,
// more than the per-order limit) can be picked. The server checks every quantity again anyway.
export function TicketPicker({
  eventId,
  currency,
  tiers,
  state,
  action = reserveAction,
}: {
  eventId: string;
  currency: string;
  tiers: PickerTier[];
  state: PickerState;
  action?: ReserveAction;
}) {
  const [result, formAction, pending] = useActionState(action, null);
  const [selected, setSelected] = useState<Record<string, number>>({});
  const count = tiers.reduce((sum, t) => sum + (selected[t.id] ?? 0), 0);
  const subtotal = tiers.reduce((sum, t) => sum + t.priceMinor * (selected[t.id] ?? 0), 0);
  const presaleOnSale = state !== "closed" && tiers.some((t) => t.presale && t.choices.length > 0);
  const presaleChosen = tiers.some((t) => t.presale && (selected[t.id] ?? 0) > 0);

  return (
    <form action={formAction} className="mt-4 flex flex-col gap-5">
      <input type="hidden" name="eventId" value={eventId} />
      <ul className="flex flex-col gap-3">
        {tiers.map((tier) => {
          const chosen = (selected[tier.id] ?? 0) > 0;
          const buyable = state !== "closed" && tier.choices.length > 0;
          return (
            <li
              key={tier.id}
              className={cn(
                "flex flex-col gap-3 rounded-xl p-4 ring-1 transition-shadow",
                chosen ? "ring-2 ring-primary" : "ring-foreground/10",
              )}
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex min-w-0 flex-col gap-1">
                  <span className={cn("font-semibold", !buyable && state !== "closed" && "text-muted-foreground")}>
                    {tier.name}
                  </span>
                  {tier.description && <p className="text-sm text-muted-foreground">{tier.description}</p>}
                </div>
                <span className="shrink-0 text-lg font-bold">
                  {tier.priceMinor === 0 ? "Free" : formatMoney(tier.priceMinor, currency)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-4">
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
                {buyable && (
                  <QuantityStepper
                    tier={tier}
                    value={selected[tier.id] ?? 0}
                    disabled={state === "loading" || pending}
                    onChange={(quantity) => setSelected((current) => ({ ...current, [tier.id]: quantity }))}
                  />
                )}
              </div>
            </li>
          );
        })}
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
            <Button type="submit" size="lg" className="h-11" disabled={pending || state === "loading" || count === 0}>
              {pending ? "Holding your tickets…" : "Get tickets"}
            </Button>
            <p className="text-center text-xs text-muted-foreground">
              {subtotal > 0 ? "Fees shown at checkout. " : ""}Tickets are held for 10 minutes while you check out.
            </p>
          </div>
        </>
      )}
    </form>
  );
}

function QuantityStepper({
  tier,
  value,
  disabled,
  onChange,
}: {
  tier: PickerTier;
  value: number;
  disabled: boolean;
  onChange: (quantity: number) => void;
}) {
  // 0 then the allowed quantities, so a tier with a minimum of 2 steps 0 → 2 → 3.
  const steps = [0, ...tier.choices];
  const index = Math.max(steps.indexOf(value), 0);

  return (
    <div className="flex shrink-0 items-center gap-2">
      <input type="hidden" name={`qty:${tier.id}`} value={steps[index]} />
      <Button
        type="button"
        variant="outline"
        size="icon-lg"
        className="size-10"
        disabled={disabled || index === 0}
        onClick={() => onChange(steps[index - 1])}
        aria-label={`Remove one ${tier.name}`}
      >
        <MinusIcon aria-hidden />
      </Button>
      <span className="w-6 text-center text-base font-semibold tabular-nums">
        {steps[index]}
      </span>
      <Button
        type="button"
        variant="outline"
        size="icon-lg"
        className="size-10"
        disabled={disabled || index === steps.length - 1}
        onClick={() => onChange(steps[index + 1])}
        aria-label={`Add one ${tier.name}`}
      >
        <PlusIcon aria-hidden />
      </Button>
    </div>
  );
}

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

// VIP and table tiers get the gold marker, read from the name the organizer gave the tier.
const isPremium = (name: string) => /\b(v?vip|tables?)\b/i.test(name);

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
    <form action={formAction} className="flex flex-col">
      <input type="hidden" name="eventId" value={eventId} />
      <ul className="flex flex-col">
        {tiers.map((tier) => {
          const chosen = (selected[tier.id] ?? 0) > 0;
          const unavailable = state !== "closed" && tier.choices.length === 0;
          return (
            <li
              key={tier.id}
              className={cn(
                "flex items-start justify-between gap-4 border-b border-l-[3px] border-l-transparent px-5 py-4 transition-colors sm:pr-6",
                chosen && "border-l-primary bg-primary/4",
                unavailable && "bg-muted/40",
              )}
            >
              <div className="flex min-w-0 flex-col gap-1">
                <span className="flex flex-wrap items-center gap-2">
                  <span className={cn("font-semibold", unavailable && "text-muted-foreground")}>{tier.name}</span>
                  {isPremium(tier.name) && (
                    <span className="rounded-sm bg-vip px-1.5 py-0.5 text-[0.625rem] leading-none font-bold tracking-wide text-vip-foreground uppercase">
                      VIP
                    </span>
                  )}
                </span>
                <span className="text-[1.0625rem] font-semibold tabular-nums">
                  {tier.priceMinor === 0 ? "Free" : formatMoney(tier.priceMinor, currency)}
                </span>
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
                <QuantityStepper
                  tier={tier}
                  value={selected[tier.id] ?? 0}
                  disabled={state === "loading" || pending}
                  onChange={(quantity) => setSelected((current) => ({ ...current, [tier.id]: quantity }))}
                />
              )}
            </li>
          );
        })}
      </ul>

      {state !== "closed" && (
        <div className="flex flex-col gap-4 p-5 sm:p-6">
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
              />
            </Field>
          )}

          <FormAlert message={result && !result.ok ? result.error.message : null} />

          <div className="flex flex-col gap-3">
            {/* Announced as the buyer changes quantities. */}
            <p className="flex min-h-6 items-baseline justify-between" aria-live="polite">
              {count > 0 ? (
                <>
                  <span className="text-sm text-muted-foreground">
                    {count} {count === 1 ? "item" : "items"} · subtotal
                  </span>
                  <span className="text-lg font-semibold tabular-nums">{subtotal === 0 ? "Free" : formatMoney(subtotal, currency)}</span>
                </>
              ) : (
                <span className="text-sm text-muted-foreground">Choose how many tickets you need.</span>
              )}
            </p>
            <Button type="submit" size="lg" className="w-full" disabled={pending || state === "loading" || count === 0}>
              {pending ? "Holding your tickets…" : "Get tickets"}
            </Button>
            <p className="text-center text-xs text-muted-foreground">
              {subtotal > 0 ? "Fees shown before you pay. " : ""}Tickets are held for 10 minutes while you check out.
            </p>
          </div>
        </div>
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
        size="icon"
        className="rounded-full"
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
        variant={index === 0 ? "ink" : "outline"}
        size="icon"
        className="rounded-full"
        disabled={disabled || index === steps.length - 1}
        onClick={() => onChange(steps[index + 1])}
        aria-label={`Add one ${tier.name}`}
      >
        <PlusIcon aria-hidden />
      </Button>
    </div>
  );
}

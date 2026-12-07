import { LockIcon, UsersIcon } from "lucide-react";
import { cn } from "cn";

import { Button } from "@/components/ui/button";
import { formatShortDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";

import { TIER_STATUS_LABELS, type TierStatus } from "../badges";
import type { PublicEvent } from "../data";

const STATUS_STYLES: Record<TierStatus, string> = {
  "on-sale": "text-muted-foreground",
  "few-left": "font-semibold text-primary",
  "sold-out": "font-semibold text-destructive",
  "not-started": "text-muted-foreground",
  ended: "text-muted-foreground",
};

// The ticket list beside (desktop) or below (mobile) the event details. Choosing quantities and
// paying arrive with checkout in Phase 4; until then it shows prices and availability only.
export function TicketPanel({ event }: { event: PublicEvent }) {
  const closed = event.badges.includes("cancelled") || event.badges.includes("ended");

  return (
    <section id="tickets" aria-labelledby="tickets-heading" className="scroll-mt-20 rounded-xl bg-card p-5 ring-1 ring-foreground/10">
      <h2 id="tickets-heading" className="text-xl font-bold">
        Tickets
      </h2>

      {event.tiers.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">Tickets for this event haven&apos;t been released yet.</p>
      ) : (
        <ul className="mt-4 flex flex-col divide-y">
          {event.tiers.map((tier) => (
            <li key={tier.id} className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0">
              <div className="flex items-start justify-between gap-3">
                <span className="font-semibold">{tier.name}</span>
                <span className="shrink-0 font-semibold">
                  {tier.priceMinor === 0 ? "Free" : formatMoney(tier.priceMinor, event.currency)}
                </span>
              </div>
              {tier.description && <p className="text-sm text-muted-foreground">{tier.description}</p>}
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                <span className={cn(STATUS_STYLES[tier.status])}>
                  {tier.status === "not-started" && tier.salesStartAt
                    ? `On sale ${formatShortDate(tier.salesStartAt, event.timezone)}`
                    : TIER_STATUS_LABELS[tier.status]}
                </span>
                {tier.ticketsPerUnit > 1 && (
                  <span className="flex items-center gap-1 text-muted-foreground">
                    <UsersIcon className="size-3" aria-hidden />
                    Admits {tier.ticketsPerUnit}
                  </span>
                )}
                {tier.visibility === "presale" && (
                  <span className="flex items-center gap-1 text-muted-foreground">
                    <LockIcon className="size-3" aria-hidden />
                    Presale code needed
                  </span>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {!closed && (
        <div className="mt-5 flex flex-col gap-2">
          <Button size="lg" className="h-11" disabled>
            Get tickets
          </Button>
          <p className="text-center text-xs text-muted-foreground">Online checkout opens soon.</p>
        </div>
      )}
    </section>
  );
}

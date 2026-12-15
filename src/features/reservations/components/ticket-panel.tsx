import { connection } from "next/server";
import { Suspense } from "react";

import { TIER_STATUS_LABELS, tierStatus } from "@/features/discovery/badges";
import type { PublicEvent } from "@/features/discovery/data";
import { formatShortDate } from "@/lib/dates";
import { getRedis } from "@/lib/redis";

import { liveAvailability } from "../queries";
import { TicketPicker, type PickerTier, type ReserveAction } from "./ticket-picker";

// Builds the picker rows. `live` comes from Redis at request time; without it (the cached
// placeholder, or a closed event) the statuses and counts are the cached page data's.
function pickerTiers(event: PublicEvent, live?: { now: Date; remaining: Map<string, number> }): PickerTier[] {
  return event.tiers.map((tier) => {
    const left = live?.remaining.get(tier.id) ?? tier.quantity - tier.soldCount;
    const status = live ? tierStatus({ ...tier, soldCount: tier.quantity - left }, live.now) : tier.status;
    const buyable = status === "on-sale" || status === "few-left";
    const max = Math.min(tier.maxPerOrder, left);
    return {
      id: tier.id,
      name: tier.name,
      description: tier.description,
      priceMinor: tier.priceMinor,
      ticketsPerUnit: tier.ticketsPerUnit,
      presale: tier.visibility === "presale",
      status,
      statusLabel:
        status === "not-started" && tier.salesStartAt
          ? `On sale ${formatShortDate(tier.salesStartAt, event.timezone)}`
          : TIER_STATUS_LABELS[status],
      choices: buyable && max >= tier.minPerOrder ? range(tier.minPerOrder, max) : [],
    };
  });
}

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

// The ticket list beside (desktop) or below (mobile) the event details. The event page is cached,
// so live availability streams in behind its own boundary; until it arrives the list shows the
// cached counts with the form disabled.
// A preview (the organizer's draft) lists the tickets without live stock or a way to buy.
export function TicketPanel({ event, preview = false, action }: { event: PublicEvent; preview?: boolean; action?: ReserveAction }) {
  const closed = preview || event.badges.includes("cancelled") || event.badges.includes("ended");

  return (
    <section id="tickets" aria-labelledby="tickets-heading" className="panel scroll-mt-24 overflow-hidden shadow-[0_24px_48px_-32px_rgb(22_20_15/0.35)]">
      <div className="flex items-baseline justify-between gap-4 border-b px-5 py-4 sm:px-6">
        <h2 id="tickets-heading" className="text-lg font-semibold">
          Tickets
        </h2>
        {!closed && event.tiers.length > 0 && <p className="text-xs text-muted-foreground">Prices in naira</p>}
      </div>

      {event.tiers.length === 0 ? (
        <p className="px-5 py-6 text-sm text-muted-foreground sm:px-6">Tickets for this event haven&apos;t been released yet.</p>
      ) : closed ? (
        <TicketPicker eventId={event.id} currency={event.currency} tiers={pickerTiers(event)} state="closed" />
      ) : (
        <Suspense
          fallback={
            <TicketPicker eventId={event.id} currency={event.currency} tiers={pickerTiers(event)} state="loading" />
          }
        >
          <LiveTickets event={event} action={action} />
        </Suspense>
      )}
    </section>
  );
}

async function LiveTickets({ event, action }: { event: PublicEvent; action?: ReserveAction }) {
  await connection();
  const now = new Date();
  const remaining = await liveAvailability(getRedis(), event.id, event.tiers, now);
  return <TicketPicker eventId={event.id} currency={event.currency} tiers={pickerTiers(event, { now, remaining })} state="open" action={action} />;
}

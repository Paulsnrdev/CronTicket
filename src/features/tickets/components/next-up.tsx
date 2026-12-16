import { MapPinIcon, QrCodeIcon } from "lucide-react";
import Link from "next/link";

import { DateTile } from "@/components/shared/date-tile";
import { Button } from "@/components/ui/button";
import { Countdown } from "@/features/discovery/components/countdown";
import { formatEventRange } from "@/lib/dates";

import { eventPlace, type TicketGroup } from "./ticket-list";

// The account overview's lead card: the soonest event the user has tickets for. One ticket opens
// straight away; several go to the list, where each has its own QR code.
export function NextUp({ group }: { group: TicketGroup }) {
  const { event, tickets } = group;
  const href = tickets.length === 1 ? `/account/tickets/${tickets[0].id}` : "/account/tickets";

  return (
    <section aria-labelledby="next-up-heading" className="flex flex-col gap-5 rounded-2xl bg-card p-5 ring-1 ring-foreground/10 sm:p-6">
      <p id="next-up-heading" className="text-sm font-semibold text-primary">
        Next up
      </p>
      <div className="flex items-start gap-4">
        <DateTile date={event.startsAt} timeZone={event.timezone} />
        <div className="flex min-w-0 flex-col gap-1">
          <Link href={`/events/${event.slug}`} className="text-xl font-bold text-balance hover:underline sm:text-2xl">
            {event.title}
          </Link>
          <p className="text-sm text-muted-foreground">{formatEventRange(event.startsAt, event.endsAt, event.timezone)}</p>
          <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
            <MapPinIcon className="size-4 shrink-0" aria-hidden />
            {eventPlace(event)}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
        <Countdown startsAt={event.startsAt.toISOString()} />
        <Button asChild>
          <Link href={href}>
            <QrCodeIcon aria-hidden />
            {tickets.length === 1 ? "Show ticket" : `Show ${tickets.length} tickets`}
          </Link>
        </Button>
      </div>
    </section>
  );
}

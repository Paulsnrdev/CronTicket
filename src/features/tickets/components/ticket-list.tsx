import { ChevronRightIcon, QrCodeIcon, TicketIcon } from "lucide-react";
import Link from "next/link";

import { DateTile } from "@/components/shared/date-tile";
import { Button } from "@/components/ui/button";
import { formatEventRange } from "@/lib/dates";

import type { listMyTickets } from "../queries";
import { ticketStatusLabel } from "../status";

export type TicketGroup = Awaited<ReturnType<typeof listMyTickets>>[number];

export const eventPlace = (event: TicketGroup["event"]) =>
  event.format === "online" ? "Online" : [event.venueName, event.city].filter(Boolean).join(", ");

// The signed-in user's tickets, one stub per event with a row per ticket.
export function TicketGroups({ groups }: { groups: TicketGroup[] }) {
  return (
    <ul className="flex flex-col gap-4">
      {groups.map(({ event, tickets }) => (
        <li key={event.id} className="overflow-hidden rounded-2xl bg-card ring-1 ring-foreground/10">
          <div className="flex items-start gap-4 p-5">
            <DateTile date={event.startsAt} timeZone={event.timezone} />
            <div className="flex min-w-0 flex-col gap-0.5">
              <Link href={`/events/${event.slug}`} className="text-lg font-bold text-balance hover:underline">
                {event.title}
              </Link>
              <p className="text-sm text-muted-foreground">
                {formatEventRange(event.startsAt, event.endsAt, event.timezone)} · {eventPlace(event)}
              </p>
            </div>
          </div>
          <ul className="divide-y border-t border-dashed">
            {tickets.map((ticket) => {
              const status = ticketStatusLabel(ticket);
              return (
                <li key={ticket.id}>
                  <Link href={`/account/tickets/${ticket.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-muted/50">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted">
                      <QrCodeIcon className="size-4" aria-hidden />
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="font-medium">{ticket.tierName}</span>
                      <span className="font-mono text-xs text-muted-foreground">{ticket.code}</span>
                    </span>
                    {status ? (
                      <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold">{status}</span>
                    ) : (
                      <span className="text-sm font-medium text-primary">Show ticket</span>
                    )}
                    <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  </Link>
                </li>
              );
            })}
          </ul>
        </li>
      ))}
    </ul>
  );
}

export function NoTickets({ view }: { view: "upcoming" | "past" }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl bg-card px-6 py-12 text-center ring-1 ring-foreground/10">
      <span className="flex size-14 items-center justify-center rounded-full bg-muted">
        <TicketIcon className="size-7 text-muted-foreground" aria-hidden />
      </span>
      <p className="font-semibold">{view === "upcoming" ? "No upcoming tickets" : "No past events yet"}</p>
      {view === "upcoming" && (
        <>
          <p className="max-w-md text-sm text-muted-foreground">
            Bought tickets without signing in? They appear here once you&apos;ve confirmed this account&apos;s email and
            signed in, as long as you used the same email at checkout.
          </p>
          <Button asChild>
            <Link href="/events">Find events</Link>
          </Button>
        </>
      )}
    </div>
  );
}

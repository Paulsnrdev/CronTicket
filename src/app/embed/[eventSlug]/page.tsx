import { notFound } from "next/navigation";
import { Suspense } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { getEvent } from "@/features/discovery/queries";
import { reserveEmbedAction } from "@/features/embed/actions";
import { readTheme } from "@/features/embed/theme";
import { TicketPanel } from "@/features/reservations/components/ticket-panel";
import { formatEventRange } from "@/lib/dates";

// The embed's first page: the event in one line and its tickets. Holding tickets goes to the
// embed's own checkout, as a guest.
export default function EmbedEventPage(props: PageProps<"/embed/[eventSlug]">) {
  return (
    <Suspense fallback={<Skeleton className="h-80 w-full rounded-xl" />}>
      <EmbedEvent params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}

async function EmbedEvent({ params, searchParams }: PageProps<"/embed/[eventSlug]">) {
  const event = await getEvent((await params).eventSlug);
  if (!event) notFound();
  const theme = readTheme((await searchParams).theme);
  const where = event.format === "online" ? "Online" : `${event.venueName}, ${event.city}`;

  return (
    <>
      <header>
        <h1 className="text-xl font-bold">{event.title}</h1>
        <p className="text-sm text-muted-foreground">
          {formatEventRange(event.startsAt, event.endsAt, event.timezone)} · {where}
        </p>
      </header>
      <TicketPanel event={event} action={reserveEmbedAction.bind(null, theme)} />
    </>
  );
}

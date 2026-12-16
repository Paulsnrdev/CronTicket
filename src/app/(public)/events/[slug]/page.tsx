import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { priceLabel } from "@/features/discovery/components/event-card";
import { EventGridSkeleton, EventSection } from "@/features/discovery/components/event-grid";
import { EventJsonLd } from "@/features/discovery/components/event-json-ld";
import { EventView } from "@/features/discovery/components/event-view";
import { ViewBeacon } from "@/features/discovery/components/view-beacon";
import type { PublicEvent } from "@/features/discovery/data";
import { getEvent, getRelatedEvents } from "@/features/discovery/queries";
import { formatLongDate, formatShortDate, formatTime } from "@/lib/dates";
import { env } from "@/lib/env";

export async function generateMetadata({ params }: PageProps<"/events/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const event = await getEvent(slug);
  // Crawlers wait for metadata, so they get the not-found page (marked noindex) rather than a
  // loading shell. The status is still 200 because the response has started streaming.
  if (!event) notFound();

  const where = event.format === "online" ? "Online" : `${event.venueName}, ${event.city}`;
  return {
    title: event.title,
    description: `${formatLongDate(event.startsAt, event.timezone)} · ${where}. ${event.summary}`,
    alternates: { canonical: `/events/${event.slug}` },
    openGraph: {
      title: event.title,
      description: event.summary,
      type: "website",
      images: event.bannerUrl ? [event.bannerUrl] : undefined,
    },
  };
}

// Event pages are cached per slug and refreshed in the background (ISR), so the params are read
// inside the boundary: the page shell is shared, the details stream in on a first visit.
export default function EventPage(props: PageProps<"/events/[slug]">) {
  return (
    <Suspense fallback={<EventSkeleton />}>
      <EventDetails params={props.params} />
    </Suspense>
  );
}

async function EventDetails({ params }: Pick<PageProps<"/events/[slug]">, "params">) {
  const { slug } = await params;
  const event = await getEvent(slug);
  if (!event) notFound();

  const url = new URL(`/events/${event.slug}`, env().NEXT_PUBLIC_APP_URL).toString();
  const upcoming = !event.badges.includes("ended") && !event.badges.includes("cancelled");
  const price = priceLabel(event);

  return (
    <>
      <EventJsonLd event={event} url={url} />
      <ViewBeacon eventId={event.id} />

      {/* Bottom padding keeps the footer clear of the mobile ticket bar. */}
      <div className="mx-auto w-full max-w-6xl px-4 py-6 pb-28 sm:px-6 lg:pb-10">
        <EventView event={event} url={url} />

        <div className="mt-16">
          <Suspense fallback={<EventGridSkeleton />}>
            <RelatedEvents event={event} />
          </Suspense>
        </div>
      </div>

      {/* Phones: the ticket list is far down the page, so keep a way to it on screen. */}
      {upcoming && event.tiers.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-10 border-t bg-background/95 px-4 py-3 backdrop-blur lg:hidden">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
            <div className="flex min-w-0 flex-col">
              <span className="font-semibold">{price ?? "Tickets"}</span>
              <span className="truncate text-sm text-muted-foreground">
                {formatShortDate(event.startsAt, event.timezone)} · {formatTime(event.startsAt, event.timezone)}
              </span>
            </div>
            <Button asChild size="lg" className="h-11 px-6">
              <a href="#tickets">Get tickets</a>
            </Button>
          </div>
        </div>
      )}
    </>
  );
}

async function RelatedEvents({ event }: { event: PublicEvent }) {
  const related = await getRelatedEvents({ id: event.id, categorySlug: event.categorySlug });
  return <EventSection title={`More ${event.categoryName.toLowerCase()}`} events={related} />;
}

function EventSkeleton() {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6" aria-busy="true" aria-label="Loading event">
      <div className="grid gap-10 lg:grid-cols-3">
        <div className="flex flex-col gap-4 lg:col-span-2">
          <Skeleton className="aspect-video w-full rounded-2xl" />
          <Skeleton className="mt-6 h-5 w-40" />
          <Skeleton className="h-12 w-4/5" />
          <Skeleton className="h-6 w-full" />
          <Skeleton className="h-6 w-2/3" />
        </div>
        <Skeleton className="h-96 rounded-2xl" />
      </div>
    </div>
  );
}

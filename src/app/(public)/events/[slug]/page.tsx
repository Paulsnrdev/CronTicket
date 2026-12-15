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
import { formatLongDate } from "@/lib/dates";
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
      <div className="pb-24 lg:pb-0">
        <EventView event={event} url={url} />

        <div className="page-container mt-10">
          <Suspense fallback={<EventGridSkeleton />}>
            <RelatedEvents event={event} />
          </Suspense>
        </div>
      </div>

      {/* Phones: the ticket list is below the details, so keep a way to it on screen. */}
      {upcoming && event.tiers.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-card px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-8px_24px_-12px_rgb(22_20_15/0.25)] lg:hidden">
          <div className="flex items-center justify-between gap-4">
            <span className="flex min-w-0 flex-col">
              <span className="text-xs text-muted-foreground">Tickets</span>
              <span className="truncate font-semibold">{price ?? "See options"}</span>
            </span>
            <Button asChild size="lg">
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
    <div aria-busy="true" aria-label="Loading event">
      <div className="dark">
        <div className="page-container grid gap-8 py-8 sm:py-12 lg:grid-cols-2 lg:gap-12 lg:py-16">
          <Skeleton className="aspect-video w-full bg-foreground/10 lg:order-2" />
          <div className="flex flex-col gap-5">
            <Skeleton className="h-4 w-32 bg-foreground/10" />
            <Skeleton className="h-16 w-4/5 bg-foreground/10" />
            <Skeleton className="h-6 w-full bg-foreground/10" />
            <Skeleton className="h-24 w-full bg-foreground/10" />
          </div>
        </div>
      </div>
      <div className="page-container grid gap-10 py-14 lg:grid-cols-12">
        <div className="flex flex-col gap-4 lg:col-span-7">
          <Skeleton className="h-10 w-64" />
          <Skeleton className="h-5 w-full" />
          <Skeleton className="h-5 w-11/12" />
          <Skeleton className="h-5 w-2/3" />
        </div>
        <Skeleton className="h-80 lg:col-span-5 lg:col-start-8" />
      </div>
    </div>
  );
}

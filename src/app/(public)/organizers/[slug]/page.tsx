import { BadgeCheckIcon, CalendarXIcon } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { EventGrid, SectionHeading } from "@/features/discovery/components/event-grid";
import { OrganizerAvatar } from "@/features/discovery/components/organizer-avatar";
import { getOrganizer } from "@/features/discovery/queries";

const since = new Intl.DateTimeFormat("en-NG", { month: "long", year: "numeric", timeZone: "Africa/Lagos" });

export async function generateMetadata({ params }: PageProps<"/organizers/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const page = await getOrganizer(slug);
  if (!page) notFound();

  const { organizer } = page;
  return {
    title: organizer.displayName,
    description: organizer.description ?? `Upcoming events by ${organizer.displayName} on CronTicket.`,
    alternates: { canonical: `/organizers/${organizer.slug}` },
  };
}

export default function OrganizerPage(props: PageProps<"/organizers/[slug]">) {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6">
      <Suspense fallback={<OrganizerSkeleton />}>
        <OrganizerProfile params={props.params} />
      </Suspense>
    </div>
  );
}

async function OrganizerProfile({ params }: Pick<PageProps<"/organizers/[slug]">, "params">) {
  const { slug } = await params;
  const page = await getOrganizer(slug);
  if (!page) notFound();
  const { organizer, upcoming, past } = page;

  return (
    <div className="flex flex-col gap-12">
      <header className="flex flex-col gap-5 sm:flex-row sm:items-center">
        <OrganizerAvatar name={organizer.displayName} logoUrl={organizer.logoUrl} size="lg" />
        <div className="flex flex-col gap-2">
          <h1 className="text-3xl font-extrabold sm:text-4xl">{organizer.displayName}</h1>
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
            {organizer.verified && (
              <span className="flex items-center gap-1 font-semibold text-primary">
                <BadgeCheckIcon className="size-4" aria-hidden />
                Verified organizer
              </span>
            )}
            <span>On CronTicket since {since.format(organizer.createdAt)}</span>
          </p>
          {organizer.description && <p className="max-w-2xl whitespace-pre-line">{organizer.description}</p>}
        </div>
      </header>

      <section className="flex flex-col gap-4">
        <SectionHeading title="Upcoming events" />
        {upcoming.length > 0 ? (
          <EventGrid events={upcoming} />
        ) : (
          <p className="flex items-center gap-2 rounded-xl border border-dashed px-6 py-10 text-muted-foreground">
            <CalendarXIcon className="size-5" aria-hidden />
            No upcoming events right now. Check back soon.
          </p>
        )}
      </section>

      {past.length > 0 && (
        <section className="flex flex-col gap-4">
          <SectionHeading title="Past events" />
          <EventGrid events={past} />
        </section>
      )}
    </div>
  );
}

function OrganizerSkeleton() {
  return (
    <div className="flex flex-col gap-12" aria-busy="true" aria-label="Loading organizer">
      <div className="flex items-center gap-5">
        <Skeleton className="size-20 rounded-full" />
        <div className="flex flex-col gap-2">
          <Skeleton className="h-10 w-64" />
          <Skeleton className="h-4 w-48" />
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-72" />
        ))}
      </div>
    </div>
  );
}

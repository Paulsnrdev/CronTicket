import { BadgeCheckIcon, CalendarXIcon } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { EmptyState } from "@/components/shared/empty-state";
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
    <div className="page-container py-10 sm:py-14">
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
    <div className="flex flex-col gap-20">
      <header className="grid gap-8 lg:grid-cols-12 lg:items-end">
        <div className="flex flex-col gap-6 lg:col-span-8">
          <OrganizerAvatar name={organizer.displayName} logoUrl={organizer.logoUrl} size="lg" />
          <div className="flex flex-col gap-3">
            <p className="eyebrow text-primary">Organizer</p>
            <h1 className="display text-5xl sm:text-6xl">{organizer.displayName}</h1>
            {organizer.description && <p className="max-w-2xl text-lg text-pretty whitespace-pre-line text-muted-foreground">{organizer.description}</p>}
          </div>
        </div>
        <dl className="grid grid-cols-2 gap-6 border-t pt-6 lg:col-span-4">
          <div className="flex flex-col gap-1">
            <dt className="eyebrow text-muted-foreground">Status</dt>
            <dd className="flex items-center gap-1.5 font-medium">
              {organizer.verified ? (
                <>
                  <BadgeCheckIcon className="size-4 text-primary" aria-hidden />
                  Verified
                </>
              ) : (
                "Not verified yet"
              )}
            </dd>
          </div>
          <div className="flex flex-col gap-1">
            <dt className="eyebrow text-muted-foreground">On CronTicket since</dt>
            <dd className="font-medium">{since.format(organizer.createdAt)}</dd>
          </div>
        </dl>
      </header>

      <section className="flex flex-col gap-8">
        <SectionHeading title="Upcoming events" />
        {upcoming.length > 0 ? (
          <EventGrid events={upcoming} />
        ) : (
          <EmptyState icon={CalendarXIcon} title="No upcoming events right now">
            Check back soon.
          </EmptyState>
        )}
      </section>

      {past.length > 0 && (
        <section className="flex flex-col gap-8">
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

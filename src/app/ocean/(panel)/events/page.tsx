import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { PageSkeleton } from "@/components/shared/skeletons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { getDb } from "@/db";
import { listAdminEvents } from "@/features/admin/events";
import { readEventFilters } from "@/features/admin/schemas";
import { EventStatusBadge } from "@/features/events/components/status-badge";
import { formatEventRange } from "@/lib/dates";
import { requireArea } from "@/server/session";

export const metadata: Metadata = { title: "Events" };

export default function AdminEventsPage(props: PageProps<"/ocean/events">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Events searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Events({ searchParams }: Pick<PageProps<"/ocean/events">, "searchParams">) {
  await requireArea("admin");
  const filters = readEventFilters(await searchParams);
  const { events, more } = await listAdminEvents(getDb(), filters);
  const queue = filters.status === "pending_review";
  const pageLink = (page: number) => {
    const params = new URLSearchParams();
    if (filters.q) params.set("q", filters.q);
    params.set("status", filters.status ?? "all");
    if (page > 1) params.set("page", String(page));
    return `/ocean/events?${params}`;
  };

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-3xl font-bold">{queue ? "Events to review" : "Events"}</h1>
        {queue && <p className="mt-1 text-sm text-muted-foreground">Oldest submission first.</p>}
      </div>

      <form method="get" className="flex flex-wrap items-end gap-3 rounded-2xl bg-card p-4 ring-1 ring-foreground/10 sm:p-5" role="search">
        <label className="flex min-w-56 flex-1 flex-col gap-1 text-sm font-medium">
          Title
          <Input name="q" defaultValue={filters.q} type="search" />
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">
          Status
          <NativeSelect name="status" defaultValue={filters.status ?? "all"}>
            <option value="pending_review">Waiting for review</option>
            <option value="all">Any</option>
            <option value="published">Live or ended</option>
            <option value="rejected">Changes needed</option>
            <option value="suspended">Suspended</option>
            <option value="draft">Draft</option>
            <option value="cancelled">Cancelled</option>
          </NativeSelect>
        </label>
        <Button type="submit">Search</Button>
      </form>

      {events.length === 0 ? (
        <p className="rounded-2xl border border-dashed p-6 text-center text-sm text-muted-foreground">
          {queue ? "Nothing waiting for review." : "No events match."}
        </p>
      ) : (
        <ul className="flex flex-col divide-y overflow-hidden rounded-2xl bg-card ring-1 ring-foreground/10">
          {events.map((event) => (
            <li key={event.id}>
              <Link href={`/ocean/events/${event.id}`} className="flex flex-wrap items-center justify-between gap-3 p-4 hover:bg-muted/50">
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="font-medium">
                    {event.title}
                    {event.isFeatured && <span className="ml-2 rounded-full bg-highlight px-2 py-0.5 text-xs font-semibold text-highlight-foreground">Featured</span>}
                  </span>
                  <span className="text-sm text-muted-foreground">
                    {event.organizerName} · {formatEventRange(event.startsAt, event.endsAt, event.timezone)}
                  </span>
                </span>
                <EventStatusBadge status={event.status} endsAt={event.endsAt} />
              </Link>
            </li>
          ))}
        </ul>
      )}

      {(filters.page > 1 || more) && (
        <nav aria-label="Pages" className="flex justify-between">
          {filters.page > 1 ? (
            <Button asChild variant="outline" size="sm">
              <Link href={pageLink(filters.page - 1)}>Previous</Link>
            </Button>
          ) : (
            <span />
          )}
          {more && (
            <Button asChild variant="outline" size="sm">
              <Link href={pageLink(filters.page + 1)}>Next</Link>
            </Button>
          )}
        </nav>
      )}
    </div>
  );
}

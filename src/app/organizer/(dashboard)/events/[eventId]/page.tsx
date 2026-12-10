import { ArrowLeftIcon, PencilIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";

import { PageSkeleton } from "@/components/shared/skeletons";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db";
import { REFUND_POLICIES } from "@/features/checkout/refund-policy";
import { EventStatusBadge } from "@/features/events/components/status-badge";
import { getOrganizerEvent } from "@/features/events/queries";
import { EVENT_STATUS } from "@/features/events/status";
import { requireOrganizer } from "@/features/organizers/queries";
import { EVENT_TIMEZONES, formatEventRange } from "@/lib/dates";

export const metadata: Metadata = { title: "Event" };

export default function EventPage(props: PageProps<"/organizer/events/[eventId]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Event params={props.params} />
    </Suspense>
  );
}

async function Event({ params }: Pick<PageProps<"/organizer/events/[eventId]">, "params">) {
  const { organizer } = await requireOrganizer();
  const id = z.uuid().safeParse((await params).eventId);
  if (!id.success) notFound();
  const event = await getOrganizerEvent(getDb(), organizer.id, id.data);
  if (!event) notFound();
  const editable = event.status === "draft" || event.status === "rejected";
  const timezone = EVENT_TIMEZONES.find((zone) => zone.value === event.timezone)?.label ?? event.timezone;

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <Link href="/organizer/events" className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeftIcon className="size-4" aria-hidden />
        Your events
      </Link>
      <div className="flex flex-col gap-2">
        <EventStatusBadge status={event.status} />
        <h1 className="text-3xl font-bold">{event.title}</h1>
        <p className="text-sm text-muted-foreground">{EVENT_STATUS[event.status].detail}</p>
      </div>

      <section className="flex flex-col gap-4 rounded-xl border p-4 sm:p-6">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-xl font-semibold">Details</h2>
          {editable && (
            <Button asChild variant="outline" size="sm">
              <Link href={`/organizer/events/${event.id}/edit`}>
                <PencilIcon aria-hidden />
                Edit
              </Link>
            </Button>
          )}
        </div>
        <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-[auto_1fr]">
          <dt className="text-muted-foreground">When</dt>
          <dd>
            {formatEventRange(event.startsAt, event.endsAt, event.timezone)}
            <span className="block text-muted-foreground">{timezone}</span>
          </dd>
          <dt className="text-muted-foreground">Where</dt>
          <dd>
            {event.format === "online"
              ? "Online"
              : [event.venueName, event.address, event.city, event.state].filter(Boolean).join(", ")}
          </dd>
          <dt className="text-muted-foreground">Fee</dt>
          <dd>{event.feeBearer === "buyer" ? "Buyers pay the CronTicket fee" : "You pay the CronTicket fee"}</dd>
          <dt className="text-muted-foreground">Refunds</dt>
          <dd>{REFUND_POLICIES[event.refundPolicy].title}</dd>
          <dt className="text-muted-foreground">Age limit</dt>
          <dd>{event.minAge ? `${event.minAge}+ only` : "None"}</dd>
        </dl>
      </section>

      <section className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground sm:p-6">
        <h2 className="mb-1 text-base font-semibold text-foreground">Tickets</h2>
        Ticket setup, preview and submitting for review come next.
      </section>
    </div>
  );
}

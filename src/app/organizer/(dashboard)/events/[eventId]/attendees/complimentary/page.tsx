import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";

import { EmptyState } from "@/components/shared/empty-state";
import { PageSkeleton } from "@/components/shared/skeletons";
import { getDb } from "@/db";
import { ComplimentaryForm } from "@/features/attendees/components/complimentary-form";
import { getOrganizerEvent } from "@/features/events/queries";
import { requireOrganizer } from "@/features/organizers/queries";
import { listEventTiers } from "@/features/ticket-tiers/queries";

export const metadata: Metadata = { title: "Send complimentary tickets" };

type Props = PageProps<"/organizer/events/[eventId]/attendees/complimentary">;

export default function ComplimentaryPage(props: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Complimentary params={props.params} />
    </Suspense>
  );
}

async function Complimentary({ params }: Pick<Props, "params">) {
  const { organizer } = await requireOrganizer();
  const id = z.uuid().safeParse((await params).eventId);
  if (!id.success) notFound();
  const db = getDb();
  const [event, tiers] = await Promise.all([getOrganizerEvent(db, organizer.id, id.data), listEventTiers(db, organizer.id, id.data)]);
  if (!event) notFound();
  const open = event.status === "published" && event.endsAt > new Date();

  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold text-balance sm:text-3xl">Send complimentary tickets</h1>
        <p className="mt-1 text-muted-foreground">
          {event.title}. Free tickets for guests, press or partners. They come out of the ticket type&apos;s stock, carry no fees and
          aren&apos;t counted as sales.
        </p>
      </div>
      {!open ? (
        <EmptyState title="Complimentary tickets can be sent while the event is live and hasn&apos;t ended." className="py-10" />
      ) : tiers.length === 0 ? (
        <EmptyState title="Add a ticket type first." className="py-10" />
      ) : (
        <ComplimentaryForm
          eventId={event.id}
          tiers={tiers.map((tier) => ({ id: tier.id, name: tier.name, left: Math.max(0, tier.quantity - tier.soldCount), ticketsPerUnit: tier.ticketsPerUnit }))}
        />
      )}
    </div>
  );
}

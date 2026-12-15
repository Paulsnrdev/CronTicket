import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";

import { PageSkeleton } from "@/components/shared/skeletons";
import { getDb } from "@/db";
import { getOrganizerEvent } from "@/features/events/queries";
import { requireOrganizer } from "@/features/organizers/queries";
import { PromoForm } from "@/features/promo-codes/components/promo-form";
import { NEW_PROMO_DEFAULTS } from "@/features/promo-codes/queries";
import { listEventTiers } from "@/features/ticket-tiers/queries";
import { EVENT_TIMEZONES } from "@/lib/dates";

export const metadata: Metadata = { title: "Add promo code" };

export default function NewPromoPage(props: PageProps<"/organizer/events/[eventId]/promo-codes/new">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <NewPromo params={props.params} />
    </Suspense>
  );
}

async function NewPromo({ params }: Pick<PageProps<"/organizer/events/[eventId]/promo-codes/new">, "params">) {
  const { organizer } = await requireOrganizer();
  const id = z.uuid().safeParse((await params).eventId);
  if (!id.success) notFound();
  const db = getDb();
  const [event, tiers] = await Promise.all([getOrganizerEvent(db, organizer.id, id.data), listEventTiers(db, organizer.id, id.data)]);
  if (!event) notFound();
  const zone = EVENT_TIMEZONES.find((z) => z.value === event.timezone)?.label ?? event.timezone;

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold text-balance sm:text-3xl">Add promo code</h1>
        <p className="mt-1 text-muted-foreground">{event.title}</p>
      </div>
      <PromoForm
        eventId={event.id}
        defaultValues={NEW_PROMO_DEFAULTS}
        tiers={tiers.map(({ id, name }) => ({ id, name }))}
        timezoneLabel={zone}
      />
    </div>
  );
}

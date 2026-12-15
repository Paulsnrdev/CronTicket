import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";

import { PageSkeleton } from "@/components/shared/skeletons";
import { getDb } from "@/db";
import { getOrganizerEvent } from "@/features/events/queries";
import { requireOrganizer } from "@/features/organizers/queries";
import { TierForm } from "@/features/ticket-tiers/components/tier-form";
import { NEW_TIER_DEFAULTS } from "@/features/ticket-tiers/queries";
import { EVENT_TIMEZONES } from "@/lib/dates";

export const metadata: Metadata = { title: "Add ticket types" };

export default function NewTierPage(props: PageProps<"/organizer/events/[eventId]/tickets/new">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <NewTier params={props.params} />
    </Suspense>
  );
}

async function NewTier({ params }: Pick<PageProps<"/organizer/events/[eventId]/tickets/new">, "params">) {
  const { organizer } = await requireOrganizer();
  const id = z.uuid().safeParse((await params).eventId);
  if (!id.success) notFound();
  const event = await getOrganizerEvent(getDb(), organizer.id, id.data);
  if (!event) notFound();
  const zone = EVENT_TIMEZONES.find((z) => z.value === event.timezone)?.label ?? event.timezone;

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold text-balance sm:text-3xl">Add ticket types</h1>
        <p className="mt-1 text-muted-foreground">{event.title}</p>
      </div>
      <TierForm eventId={event.id} defaultValues={NEW_TIER_DEFAULTS} timezoneLabel={zone} />
    </div>
  );
}

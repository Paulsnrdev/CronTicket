import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";

import { PageSkeleton } from "@/components/shared/skeletons";
import { getDb } from "@/db";
import { requireOrganizer } from "@/features/organizers/queries";
import { TierForm } from "@/features/ticket-tiers/components/tier-form";
import { getOrganizerTier, toTierInput } from "@/features/ticket-tiers/queries";
import { EVENT_TIMEZONES } from "@/lib/dates";

export const metadata: Metadata = { title: "Edit ticket type" };

export default function EditTierPage(props: PageProps<"/organizer/events/[eventId]/tickets/[tierId]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <EditTier params={props.params} />
    </Suspense>
  );
}

async function EditTier({ params }: Pick<PageProps<"/organizer/events/[eventId]/tickets/[tierId]">, "params">) {
  const { organizer } = await requireOrganizer();
  const { tierId } = await params;
  const id = z.uuid().safeParse(tierId);
  if (!id.success) notFound();
  const found = await getOrganizerTier(getDb(), organizer.id, id.data);
  if (!found) notFound();
  const { tier, event } = found;
  const zone = EVENT_TIMEZONES.find((z) => z.value === event.timezone)?.label ?? event.timezone;

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold text-balance sm:text-3xl">Edit {tier.name}</h1>
        <p className="mt-1 text-muted-foreground">{event.title}</p>
      </div>
      <TierForm
        eventId={event.id}
        tierId={tier.id}
        defaultValues={toTierInput(tier, event.timezone)}
        hasPresaleCode={Boolean(tier.presalePasswordHash)}
        sold={tier.soldCount}
        timezoneLabel={zone}
      />
    </div>
  );
}

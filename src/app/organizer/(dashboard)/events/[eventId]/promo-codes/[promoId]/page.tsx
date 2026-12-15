import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";

import { PageSkeleton } from "@/components/shared/skeletons";
import { getDb } from "@/db";
import { requireOrganizer } from "@/features/organizers/queries";
import { PromoForm } from "@/features/promo-codes/components/promo-form";
import { getOrganizerPromoCode, toPromoInput } from "@/features/promo-codes/queries";
import { listEventTiers } from "@/features/ticket-tiers/queries";
import { EVENT_TIMEZONES } from "@/lib/dates";

export const metadata: Metadata = { title: "Edit promo code" };

export default function EditPromoPage(props: PageProps<"/organizer/events/[eventId]/promo-codes/[promoId]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <EditPromo params={props.params} />
    </Suspense>
  );
}

async function EditPromo({ params }: Pick<PageProps<"/organizer/events/[eventId]/promo-codes/[promoId]">, "params">) {
  const { organizer } = await requireOrganizer();
  const id = z.uuid().safeParse((await params).promoId);
  if (!id.success) notFound();
  const db = getDb();
  const found = await getOrganizerPromoCode(db, organizer.id, id.data);
  if (!found) notFound();
  const { promo, event } = found;
  const tiers = await listEventTiers(db, organizer.id, event.id);
  const zone = EVENT_TIMEZONES.find((z) => z.value === event.timezone)?.label ?? event.timezone;

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold text-balance sm:text-3xl">Edit {promo.code}</h1>
        <p className="mt-1 text-muted-foreground">{event.title}</p>
      </div>
      <PromoForm
        eventId={event.id}
        promoId={promo.id}
        defaultValues={toPromoInput(promo, event.timezone)}
        tiers={tiers.map(({ id, name }) => ({ id, name }))}
        used={promo.usedCount}
        timezoneLabel={zone}
      />
    </div>
  );
}

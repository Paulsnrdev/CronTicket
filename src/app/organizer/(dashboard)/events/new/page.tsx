import type { Metadata } from "next";
import { Suspense } from "react";

import { PageSkeleton } from "@/components/shared/skeletons";
import { getDb } from "@/db";
import { getFeeSettings } from "@/features/checkout/settings";
import { EventDetailsForm, NEW_EVENT_DEFAULTS } from "@/features/events/components/event-details-form";
import { listEventCategories } from "@/features/events/queries";
import { requireOrganizer } from "@/features/organizers/queries";

export const metadata: Metadata = { title: "New event" };

export default function NewEventPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <NewEvent />
    </Suspense>
  );
}

async function NewEvent() {
  await requireOrganizer();
  const db = getDb();
  const [categories, feeSettings] = await Promise.all([listEventCategories(db), getFeeSettings(db)]);

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <div>
        <h1 className="text-3xl font-bold">New event</h1>
        <p className="mt-1 text-muted-foreground">Saved as a private draft. You&apos;ll add tickets next.</p>
      </div>
      <EventDetailsForm categories={categories} feeSettings={feeSettings} defaultValues={NEW_EVENT_DEFAULTS} />
    </div>
  );
}

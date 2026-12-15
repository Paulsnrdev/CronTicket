import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/shared/page-header";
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
    <div className="flex max-w-3xl flex-col gap-8">
      <PageHeader
        eyebrow="New event"
        title="Tell people about your event"
        description="Four short steps, saved as a private draft. Then you add ticket types and a picture, preview the page and submit it for review."
      />
      <EventDetailsForm categories={categories} feeSettings={feeSettings} defaultValues={NEW_EVENT_DEFAULTS} />
    </div>
  );
}

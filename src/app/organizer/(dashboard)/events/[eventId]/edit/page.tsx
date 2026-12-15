import { ArrowLeftIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";

import { PageSkeleton } from "@/components/shared/skeletons";
import { getDb } from "@/db";
import { getFeeSettings } from "@/features/checkout/settings";
import { EventDetailsForm } from "@/features/events/components/event-details-form";
import { getOrganizerEvent, listEventCategories, toDetailsInput } from "@/features/events/queries";
import { soldUnits } from "@/features/events/service";
import { EVENT_STATUS } from "@/features/events/status";
import { ImageUpload } from "@/features/media/components/image-upload";
import { requireOrganizer } from "@/features/organizers/queries";

export const metadata: Metadata = { title: "Edit event" };

export default function EditEventPage(props: PageProps<"/organizer/events/[eventId]/edit">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <EditEvent params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}

// ?step=fees opens the wizard on "Fees and policies", linked from the event page.
const STEP_PARAMS: Record<string, number> = { fees: 3 };

async function EditEvent({ params, searchParams }: Pick<PageProps<"/organizer/events/[eventId]/edit">, "params" | "searchParams">) {
  const { organizer } = await requireOrganizer();
  const id = z.uuid().safeParse((await params).eventId);
  if (!id.success) notFound();
  const db = getDb();
  const [event, categories, feeSettings] = await Promise.all([
    getOrganizerEvent(db, organizer.id, id.data),
    listEventCategories(db),
    getFeeSettings(db),
  ]);
  if (!event) notFound();
  const editable = event.status === "draft" || event.status === "rejected" || event.status === "published";
  const locked = event.status === "published" && (await soldUnits(db, event.id)) > 0;
  const { step } = await searchParams;
  const initialStep = (typeof step === "string" && STEP_PARAMS[step]) || 0;

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <Link href={`/organizer/events/${event.id}`} className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeftIcon className="size-4" aria-hidden />
        {event.title}
      </Link>
      <h1 className="text-2xl font-semibold text-balance sm:text-3xl">Edit details</h1>
      {editable && (
        <section aria-labelledby="banner" className="flex flex-col gap-3">
          <h2 id="banner" className="text-xl font-semibold">
            Banner
          </h2>
          <ImageUpload
            kind="banner"
            eventId={event.id}
            currentUrl={event.bannerUrl}
            pendingUrl={event.pendingBannerUrl}
            label="Banner"
            hint="Shown at the top of the event page and on event cards, cropped to 16:9. Use 1600 × 900 or larger; JPG, PNG or WebP, up to 10 MB."
          />
        </section>
      )}
      {editable ? (
        <EventDetailsForm categories={categories} feeSettings={feeSettings} defaultValues={toDetailsInput(event)} eventId={event.id} locked={locked} initialStep={initialStep} />
      ) : (
        <p className="rounded-xl border p-6 text-muted-foreground bg-card">
          {EVENT_STATUS[event.status].label}: this event can&apos;t be edited right now. {EVENT_STATUS[event.status].detail}
        </p>
      )}
    </div>
  );
}

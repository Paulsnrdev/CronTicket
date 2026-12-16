import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";

import { PageSkeleton } from "@/components/shared/skeletons";
import { getDb } from "@/db";
import { EmbedSnippet } from "@/features/embed/components/embed-snippet";
import { getOrganizerEvent } from "@/features/events/queries";
import { requireOrganizer } from "@/features/organizers/queries";
import { env } from "@/lib/env";

export const metadata: Metadata = { title: "Sell on your website" };

export default function EmbedPage(props: PageProps<"/organizer/events/[eventId]/embed">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Embed params={props.params} />
    </Suspense>
  );
}

async function Embed({ params }: Pick<PageProps<"/organizer/events/[eventId]/embed">, "params">) {
  const { organizer } = await requireOrganizer();
  const id = z.uuid().safeParse((await params).eventId);
  if (!id.success) notFound();
  const event = await getOrganizerEvent(getDb(), organizer.id, id.data);
  if (!event) notFound();

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h2 className="text-xl font-bold">Sell on your website</h2>
        <p className="text-sm text-muted-foreground">
          Add a ticket box to your own website. Buyers pick tickets and enter their details there, then pay on Paystack in a new
          tab. Sales, fees and payouts work the same as on CronTicket.
        </p>
      </div>
      {event.status !== "published" && (
        <p className="rounded-2xl bg-muted px-4 py-3 text-sm">
          The box shows tickets once this event is published. Until then it says tickets aren&apos;t available.
        </p>
      )}
      <div className="rounded-2xl bg-card p-5 ring-1 ring-foreground/10 sm:p-6">
        <EmbedSnippet appUrl={env().NEXT_PUBLIC_APP_URL} eventSlug={event.slug} />
      </div>
    </div>
  );
}

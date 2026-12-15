import { ArrowLeftIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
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
      <Link href={`/organizer/events/${event.id}`} className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeftIcon className="size-4" aria-hidden />
        {event.title}
      </Link>
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold text-balance sm:text-3xl">Sell on your website</h1>
        <p className="text-muted-foreground">
          Add a ticket box to your own website. Buyers pick tickets and enter their details there, then pay on Paystack in a new
          tab. Sales, fees and payouts work the same as on CronTicket.
        </p>
      </div>
      {event.status !== "published" && (
        <p className="rounded-lg bg-muted px-4 py-3 text-sm">
          The box shows tickets once this event is published. Until then it says tickets aren&apos;t available.
        </p>
      )}
      <EmbedSnippet appUrl={env().NEXT_PUBLIC_APP_URL} eventSlug={event.slug} />
    </div>
  );
}

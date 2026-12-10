import { ArrowLeftIcon, EyeIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";

import { PageSkeleton } from "@/components/shared/skeletons";
import { getDb } from "@/db";
import { EventView } from "@/features/discovery/components/event-view";
import { getEventPreview } from "@/features/discovery/data";
import { EVENT_STATUS } from "@/features/events/status";
import { requireOrganizer } from "@/features/organizers/queries";
import { env } from "@/lib/env";

export const metadata: Metadata = { title: "Preview", robots: { index: false } };

export default function PreviewPage(props: PageProps<"/organizer/events/[eventId]/preview">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Preview params={props.params} />
    </Suspense>
  );
}

async function Preview({ params }: Pick<PageProps<"/organizer/events/[eventId]/preview">, "params">) {
  const { organizer } = await requireOrganizer();
  const id = z.uuid().safeParse((await params).eventId);
  if (!id.success) notFound();
  const event = await getEventPreview(getDb(), organizer.id, id.data, new Date());
  if (!event) notFound();
  const url = new URL(`/events/${event.slug}`, env().NEXT_PUBLIC_APP_URL).toString();

  return (
    <div className="flex flex-col gap-6">
      <Link href={`/organizer/events/${event.id}`} className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeftIcon className="size-4" aria-hidden />
        Back to {event.title}
      </Link>
      <p role="note" className="flex items-start gap-2 rounded-xl border border-primary/40 bg-primary/5 p-4 text-sm">
        <EyeIcon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
        <span>
          <span className="font-semibold">Preview.</span> This is how buyers will see your event page.{" "}
          {event.status === "published" ? "It's live now." : `${EVENT_STATUS[event.status].label}: buyers can't see it yet.`}
        </span>
      </p>
      <EventView event={event} url={url} preview />
    </div>
  );
}

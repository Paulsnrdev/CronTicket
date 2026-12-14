import { eq } from "drizzle-orm";
import { ArrowLeftIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";

import { PageSkeleton } from "@/components/shared/skeletons";
import { getDb } from "@/db";
import { events } from "@/db/schema";
import { EventView } from "@/features/discovery/components/event-view";
import { getEventPreview } from "@/features/discovery/data";
import { env } from "@/lib/env";
import { requireArea } from "@/server/session";

export const metadata: Metadata = { title: "Event preview" };

export default function AdminPreviewPage(props: PageProps<"/ocean/events/[eventId]/preview">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Preview params={props.params} />
    </Suspense>
  );
}

// The organizer's preview, for any event: the page exactly as buyers would get it.
async function Preview({ params }: Pick<PageProps<"/ocean/events/[eventId]/preview">, "params">) {
  await requireArea("admin");
  const id = z.uuid().safeParse((await params).eventId);
  if (!id.success) notFound();
  const db = getDb();
  const [owner] = await db.select({ organizerId: events.organizerId }).from(events).where(eq(events.id, id.data));
  const event = owner ? await getEventPreview(db, owner.organizerId, id.data, new Date()) : null;
  if (!event) notFound();
  const url = new URL(`/events/${event.slug}`, env().NEXT_PUBLIC_APP_URL).toString();

  return (
    <div className="flex flex-col gap-6">
      <Link href={`/ocean/events/${event.id}`} className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeftIcon className="size-4" aria-hidden />
        Back to the review
      </Link>
      <EventView event={event} url={url} preview />
    </div>
  );
}

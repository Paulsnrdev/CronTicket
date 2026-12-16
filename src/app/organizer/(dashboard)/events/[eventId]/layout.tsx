import { Suspense } from "react";
import { z } from "zod";

import { Skeleton } from "@/components/ui/skeleton";
import { getDb } from "@/db";
import { EventHeader } from "@/features/events/components/event-header";
import { getOrganizerEvent } from "@/features/events/queries";
import { requireOrganizer } from "@/features/organizers/queries";

export default function EventLayout({ children, params }: LayoutProps<"/organizer/events/[eventId]">) {
  return (
    <div className="flex flex-col">
      <Suspense fallback={<HeaderSkeleton />}>
        <Header params={params} />
      </Suspense>
      {children}
    </div>
  );
}

// An unknown or someone else's event renders no header; the page itself answers with notFound.
async function Header({ params }: Pick<LayoutProps<"/organizer/events/[eventId]">, "params">) {
  const { organizer } = await requireOrganizer();
  const id = z.uuid().safeParse((await params).eventId);
  if (!id.success) return null;
  const event = await getOrganizerEvent(getDb(), organizer.id, id.data);
  if (!event) return null;
  return <EventHeader event={event} />;
}

function HeaderSkeleton() {
  return (
    <div className="mb-8 flex flex-col gap-5" aria-busy="true" aria-label="Loading">
      <Skeleton className="h-5 w-24" />
      <div className="flex items-start gap-4">
        <Skeleton className="size-12 rounded-xl" />
        <div className="flex flex-col gap-2">
          <Skeleton className="h-5 w-20" />
          <Skeleton className="h-8 w-64" />
        </div>
      </div>
      <Skeleton className="h-11 w-full" />
    </div>
  );
}

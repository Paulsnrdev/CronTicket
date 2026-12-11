import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";

import { PageSkeleton } from "@/components/shared/skeletons";
import { getDb } from "@/db";
import { checkInStats, scannableEvent } from "@/features/scanner/check-in";
import { TicketScanner } from "@/features/scanner/components/ticket-scanner";
import { getCurrentUser } from "@/server/session";

export const metadata: Metadata = { title: "Scanner", robots: { index: false } };

export default function ScannerPage(props: PageProps<"/scan/[eventId]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Scanner params={props.params} />
    </Suspense>
  );
}

async function Scanner({ params }: Pick<PageProps<"/scan/[eventId]">, "params">) {
  const user = await getCurrentUser();
  const id = z.uuid().safeParse((await params).eventId);
  if (!user || !id.success) notFound();
  const db = getDb();
  const event = await scannableEvent(db, user, id.data);
  if (!event) notFound();
  return <TicketScanner eventId={event.id} eventTitle={event.title} initialStats={await checkInStats(db, event.id)} />;
}

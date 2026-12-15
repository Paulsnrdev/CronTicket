import { ArrowLeftIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";

import { EmptyState } from "@/components/shared/empty-state";
import { ActionButton } from "@/components/shared/action-button";
import { PageSkeleton } from "@/components/shared/skeletons";
import { getDb } from "@/db";
import { getOrganizerEvent } from "@/features/events/queries";
import { requireOrganizer } from "@/features/organizers/queries";
import { removeScannerAction, revokeInviteAction } from "@/features/scanner/actions";
import { InviteForm } from "@/features/scanner/components/invite-form";
import { listEventScanners } from "@/features/scanner/queries";
import { MAX_SCANNERS } from "@/features/scanner/staff";
import { formatDate, formatTime } from "@/lib/dates";

export const metadata: Metadata = { title: "Scanners" };

export default function ScannersPage(props: PageProps<"/organizer/events/[eventId]/scanners">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Scanners params={props.params} />
    </Suspense>
  );
}

async function Scanners({ params }: Pick<PageProps<"/organizer/events/[eventId]/scanners">, "params">) {
  const { organizer } = await requireOrganizer();
  const id = z.uuid().safeParse((await params).eventId);
  if (!id.success) notFound();
  const db = getDb();
  const [event, { staff, invites }] = await Promise.all([
    getOrganizerEvent(db, organizer.id, id.data),
    listEventScanners(db, organizer.id, id.data),
  ]);
  if (!event) notFound();
  const now = new Date();
  const open = event.endsAt > now && event.status !== "cancelled" && event.status !== "suspended";
  const full = staff.length + invites.length >= MAX_SCANNERS;

  return (
    <div className="flex max-w-3xl flex-col gap-8">
      <div className="flex flex-col gap-2">
        <Link href={`/organizer/events/${event.id}`} className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeftIcon className="size-4" aria-hidden />
          {event.title}
        </Link>
        <h1 className="text-2xl font-semibold text-balance sm:text-3xl">Scanners</h1>
        <p className="text-sm text-muted-foreground">
          Your door team. Scanners can check tickets in for this event only; they can&apos;t see sales, attendee lists or payouts. You
          can always scan your own events.
        </p>
      </div>

      <section aria-labelledby="team" className="flex flex-col gap-4">
        <h2 id="team" className="text-xl font-semibold">
          Door team
        </h2>
        {staff.length === 0 && invites.length === 0 ? (
          <EmptyState title="No scanners yet." className="py-10" />
        ) : (
          <ul className="flex flex-col divide-y rounded-xl border bg-card overflow-hidden">
            {staff.map((member) => (
              <li key={member.id} className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="font-medium">{member.name}</span>
                  <span className="break-all text-muted-foreground">{member.email}</span>
                </div>
                <ActionButton
                  action={removeScannerAction.bind(null, member.id)}
                  label="Remove"
                  pendingLabel="Removing…"
                  confirm={`Remove ${member.name}? They stop being able to scan for this event straight away.`}
                  variant="outline"
                  size="sm"
                />
              </li>
            ))}
            {invites.map((invite) => {
              const expired = invite.expiresAt <= now;
              return (
                <li key={invite.id} className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <span className="break-all font-medium">{invite.email}</span>
                    <span className={expired ? "text-destructive" : "text-muted-foreground"}>
                      {expired
                        ? "Invitation expired. Send it again below."
                        : `Invited · waiting to accept until ${formatDate(invite.expiresAt, event.timezone)}, ${formatTime(invite.expiresAt, event.timezone)}`}
                    </span>
                  </div>
                  <ActionButton
                    action={revokeInviteAction.bind(null, invite.id)}
                    label={expired ? "Remove" : "Withdraw"}
                    pendingLabel="Removing…"
                    variant="outline"
                    size="sm"
                  />
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-labelledby="invite" className="flex flex-col gap-4 rounded-xl border p-4 sm:p-6 bg-card">
        <h2 id="invite" className="text-xl font-semibold">
          Invite a scanner
        </h2>
        {!open ? (
          <p className="text-sm text-muted-foreground">This event has ended or is closed, so no one new can be invited.</p>
        ) : full ? (
          <p className="text-sm text-muted-foreground">
            You have {MAX_SCANNERS} scanners and invitations, the most allowed. Remove one to invite someone else.
          </p>
        ) : (
          <InviteForm eventId={event.id} />
        )}
      </section>
    </div>
  );
}

import { MailIcon, ScanLineIcon } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";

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
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h2 className="text-xl font-bold">Scanners</h2>
        <p className="text-sm text-muted-foreground">
          Your door team. Scanners can check tickets in for this event only; they can&apos;t see sales, attendee lists or payouts. You
          can always scan your own events.
        </p>
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] xl:items-start">
        <section aria-labelledby="team" className="flex flex-col gap-3">
          <h3 id="team" className="text-lg font-semibold">
            Door team{" "}
            <span className="font-normal text-muted-foreground tabular-nums">
              {staff.length + invites.length} of {MAX_SCANNERS}
            </span>
          </h3>
          {staff.length === 0 && invites.length === 0 ? (
            <div className="flex flex-col items-center gap-1 rounded-2xl border border-dashed px-6 py-10 text-center">
              <ScanLineIcon className="mb-2 size-8 text-muted-foreground" aria-hidden />
              <p className="font-medium">No scanners yet</p>
              <p className="text-sm text-muted-foreground">Invite the people checking tickets at the door.</p>
            </div>
          ) : (
            <ul className="flex flex-col divide-y overflow-hidden rounded-2xl bg-card ring-1 ring-foreground/10">
              {staff.map((member) => (
                <li key={member.id} className="flex items-center gap-3 p-4 text-sm">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted font-semibold uppercase" aria-hidden>
                    {member.name.trim().charAt(0)}
                  </span>
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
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
                  <li key={invite.id} className="flex items-center gap-3 p-4 text-sm">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-full border border-dashed" aria-hidden>
                      <MailIcon className="size-4 text-muted-foreground" />
                    </span>
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="break-all font-medium">{invite.email}</span>
                      <span className={expired ? "text-destructive" : "text-muted-foreground"}>
                        {expired
                          ? "Invitation expired. Send a new one to invite them again."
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

        <section aria-labelledby="invite" className="flex flex-col gap-4 rounded-2xl bg-card p-5 ring-1 ring-foreground/10 sm:p-6">
          <h3 id="invite" className="text-lg font-semibold">
            Invite a scanner
          </h3>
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
    </div>
  );
}

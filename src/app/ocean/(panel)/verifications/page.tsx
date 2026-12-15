import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";

import { EmptyState } from "@/components/shared/empty-state";
import { ActionButton } from "@/components/shared/action-button";
import { NoteForm } from "@/components/shared/note-form";
import { PageSkeleton } from "@/components/shared/skeletons";
import type { VerificationDocument } from "@/db/schema";
import { getDb } from "@/db";
import { approveVerificationAction, rejectVerificationAction } from "@/features/admin/actions";
import { listPendingVerifications } from "@/features/admin/verifications";
import { DOCUMENT_KINDS } from "@/features/organizers/schemas";
import { formatDate, formatTime } from "@/lib/dates";
import { requireArea } from "@/server/session";

export const metadata: Metadata = { title: "Verifications" };

const TZ = "Africa/Lagos";
const when = (date: Date) => `${formatDate(date, TZ)}, ${formatTime(date, TZ)}`;
const kindLabel = (kind: VerificationDocument["kind"]) => (kind in DOCUMENT_KINDS ? DOCUMENT_KINDS[kind as keyof typeof DOCUMENT_KINDS].label : "Other document");

export default function AdminVerificationsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Verifications />
    </Suspense>
  );
}

async function Verifications() {
  await requireArea("admin");
  const pending = await listPendingVerifications(getDb());

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold text-balance sm:text-3xl">Verifications</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Verifying an organizer lets them request payouts and shows a verified badge on their events. Check that the name on
          the ID matches the account and the photo and details are clear.
        </p>
      </div>
      {pending.length === 0 ? (
        <EmptyState title="No organizers waiting." className="py-10" />
      ) : (
        <ul className="flex flex-col divide-y rounded-xl border bg-card overflow-hidden">
          {pending.map((verification) => (
            <li key={verification.id} className="flex flex-col gap-4 p-4">
              <div className="flex flex-col gap-0.5">
                <Link href={`/ocean/users/${verification.user.id}`} className="font-semibold hover:underline">
                  {verification.organizer.displayName}
                </Link>
                <span className="text-sm text-muted-foreground">
                  {verification.organizer.businessName ? `${verification.organizer.businessName} · ` : ""}
                  Account name {verification.user.name}
                </span>
                <span className="text-sm text-muted-foreground">
                  {verification.organizer.email} · {verification.organizer.phone}
                </span>
                <span className="text-sm text-muted-foreground">
                  Joined {formatDate(verification.user.createdAt, TZ)} · email {verification.user.emailVerified ? "confirmed" : "not confirmed"} ·{" "}
                  {verification.events ?? 0} events · sent {when(verification.submittedAt)}
                </span>
              </div>

              {verification.documents.map((document, n) => (
                <section key={document.publicId} aria-label={kindLabel(document.kind)} className="flex flex-col gap-2">
                  <h2 className="text-sm font-semibold">
                    {kindLabel(document.kind)}
                    {document.pages > 1 && <span className="font-normal text-muted-foreground"> · {document.pages} pages</span>}
                  </h2>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {Array.from({ length: Math.min(document.pages, 10) }, (_, i) => {
                      const src = `/ocean/verifications/${verification.id}/document?n=${n}&page=${i + 1}`;
                      return (
                        <a key={src} href={src} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-lg border bg-muted">
                          {/* Served by our admin-only route, never cached: not through the image optimizer. */}
                          <Image src={src} alt={`${kindLabel(document.kind)}, page ${i + 1}`} width={800} height={600} unoptimized className="h-auto w-full" />
                        </a>
                      );
                    })}
                  </div>
                  {document.pages > 10 && <p className="text-sm text-muted-foreground">Only the first 10 pages are shown.</p>}
                </section>
              ))}

              <div className="flex flex-wrap items-start gap-3">
                <ActionButton
                  action={approveVerificationAction.bind(null, verification.id)}
                  label="Verify organizer"
                  pendingLabel="Verifying…"
                  size="sm"
                  confirm={`Verify ${verification.organizer.displayName}? They'll be able to request payouts.`}
                  success="Verified. The organizer has been told."
                />
                <details className="grow text-sm">
                  <summary className="cursor-pointer text-muted-foreground">Reject…</summary>
                  <div className="mt-3 max-w-xl">
                    <NoteForm
                      action={rejectVerificationAction.bind(null, verification.id)}
                      label="Note to the organizer"
                      description="Emailed to them. They can send their ID again."
                      minLength={10}
                      minMessage="Tell the organizer why, in a sentence or two."
                      submitLabel="Reject"
                      pendingLabel="Rejecting…"
                      success="Rejected. The organizer has been told."
                      variant="destructive"
                    />
                  </div>
                </details>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

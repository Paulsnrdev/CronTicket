import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";

import { EmptyState } from "@/components/shared/empty-state";
import { ActionButton } from "@/components/shared/action-button";
import { NoteForm } from "@/components/shared/note-form";
import { PageSkeleton } from "@/components/shared/skeletons";
import { getDb } from "@/db";
import { approveImageAction, rejectImageAction } from "@/features/admin/actions";
import { listPendingImages, type PendingImage } from "@/features/admin/images";
import { cn } from "@/lib/utils";
import { requireArea } from "@/server/session";

export const metadata: Metadata = { title: "Images" };

export default function AdminImagesPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Images />
    </Suspense>
  );
}

async function Images() {
  await requireArea("admin");
  const images = await listPendingImages(getDb());

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold text-balance sm:text-3xl">Images</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          New logos, and new banners for live events, wait here. Look for fake payment details, phone numbers or links to pay
          outside CronTicket, and anything that doesn&apos;t belong to the organizer. Until you approve, buyers keep seeing the
          current image.
        </p>
      </div>
      {images.length === 0 ? (
        <EmptyState title="No images waiting." className="py-10" />
      ) : (
        <ul className="flex flex-col divide-y rounded-xl border bg-card overflow-hidden">
          {images.map((image) => (
            <li key={`${image.kind}-${image.targetId}`} className="flex flex-col gap-4 p-4">
              <div className="flex flex-col gap-0.5">
                <span className="font-semibold">
                  {image.kind === "banner" ? (
                    <Link href={`/ocean/events/${image.targetId}`} className="hover:underline">
                      {image.title}
                    </Link>
                  ) : (
                    image.title
                  )}
                </span>
                <span className="text-sm text-muted-foreground">
                  {image.kind === "banner" ? "Event banner" : "Logo"} · {image.organizerName}
                </span>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Preview image={image} url={image.currentUrl} caption="Now" />
                <Preview image={image} url={image.pendingUrl} caption="New" />
              </div>
              <div className="flex flex-wrap items-start gap-3">
                <ActionButton
                  action={approveImageAction.bind(null, { kind: image.kind, targetId: image.targetId, url: image.pendingUrl })}
                  label="Approve"
                  pendingLabel="Approving…"
                  size="sm"
                  success="Approved. It's live now."
                />
                <details className="grow text-sm">
                  <summary className="cursor-pointer text-muted-foreground">Reject…</summary>
                  <div className="mt-3 max-w-xl">
                    <NoteForm
                      action={rejectImageAction.bind(null, { kind: image.kind, targetId: image.targetId, url: image.pendingUrl })}
                      label="Note to the organizer"
                      description="Shown in their notifications. The image is deleted; their current one stays."
                      minLength={10}
                      minMessage="Tell the organizer why, in a sentence or two."
                      submitLabel="Reject image"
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

function Preview({ image, url, caption }: { image: PendingImage; url: string | null; caption: string }) {
  const banner = image.kind === "banner";
  return (
    <figure className="flex flex-col gap-2">
      <figcaption className="text-sm font-medium">{caption}</figcaption>
      <div className={cn("relative overflow-hidden bg-muted", banner ? "aspect-video w-full rounded-xl" : "size-32 rounded-full")}>
        {url ? (
          <Image src={url} alt={`${caption} ${banner ? "banner" : "logo"}`} fill sizes={banner ? "(min-width: 640px) 50vw, 100vw" : "128px"} className="object-cover" />
        ) : (
          <span className="flex h-full items-center justify-center p-2 text-center text-sm text-muted-foreground">None</span>
        )}
      </div>
      {/* The full image, uncropped, so nothing hides outside the frame. */}
      {url && (
        <a href={url} target="_blank" rel="noreferrer" className="text-sm text-primary hover:underline">
          Open full size
        </a>
      )}
    </figure>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { PageSkeleton } from "@/components/shared/skeletons";
import { ImageUpload } from "@/features/media/components/image-upload";
import { requireOrganizer } from "@/features/organizers/queries";

export const metadata: Metadata = { title: "Profile" };

export default function OrganizerProfilePage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Profile />
    </Suspense>
  );
}

async function Profile() {
  const { organizer } = await requireOrganizer();

  return (
    <div className="flex max-w-3xl flex-col gap-8">
      <div>
        <h1 className="text-3xl font-bold">Profile</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          How buyers see you on{" "}
          <Link href={`/organizers/${organizer.slug}`} className="font-medium text-primary hover:underline">
            your public page
          </Link>{" "}
          and your events.
        </p>
      </div>
      <section aria-labelledby="logo" className="flex flex-col gap-3">
        <h2 id="logo" className="text-xl font-semibold">
          Logo
        </h2>
        <ImageUpload
          kind="logo"
          eventId={null}
          currentUrl={organizer.logoUrl}
          pendingUrl={organizer.pendingLogoUrl}
          label="Logo"
          hint="Shown in a circle next to your name. Use a square image, 400 × 400 or larger; JPG, PNG or WebP, up to 10 MB."
        />
      </section>
    </div>
  );
}

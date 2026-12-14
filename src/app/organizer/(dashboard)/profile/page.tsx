import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { PageSkeleton } from "@/components/shared/skeletons";
import { getDb } from "@/db";
import { ImageUpload } from "@/features/media/components/image-upload";
import { VerificationForm } from "@/features/organizers/components/verification-form";
import { requireOrganizer } from "@/features/organizers/queries";
import { latestVerification } from "@/features/organizers/verification";
import { formatDate } from "@/lib/dates";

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
  const verification = await latestVerification(getDb(), organizer.id);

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
      <section id="verification" aria-labelledby="verification-heading" className="flex scroll-mt-24 flex-col gap-3">
        <h2 id="verification-heading" className="text-xl font-semibold">
          Verification
        </h2>
        {organizer.verificationStatus === "verified" ? (
          <p className="text-sm text-muted-foreground">Your profile is verified. You can request payouts from your wallet.</p>
        ) : organizer.verificationStatus === "pending" ? (
          <p className="text-sm text-muted-foreground">
            Your documents{verification ? `, sent ${formatDate(verification.createdAt, "Africa/Lagos")},` : ""} are being reviewed. We&apos;ll
            email you when we&apos;re done.
          </p>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">
              We check who you are before paying out ticket money. Send a government ID with the name on your account; a business
              certificate and proof of address help us verify you faster.
            </p>
            {organizer.verificationStatus === "rejected" && verification?.rejectionReason && (
              <p className="rounded-xl border border-destructive/40 p-4 text-sm">
                <span className="font-semibold">Your last documents weren&apos;t approved.</span> {verification.rejectionReason}
              </p>
            )}
            <VerificationForm />
          </>
        )}
      </section>
    </div>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { PageSkeleton } from "@/components/shared/skeletons";
import { StatusPill } from "@/components/shared/status-pill";
import { getDb } from "@/db";
import { ImageUpload } from "@/features/media/components/image-upload";
import { VerificationForm } from "@/features/organizers/components/verification-form";
import { requireOrganizer } from "@/features/organizers/queries";
import { latestVerification } from "@/features/organizers/verification";
import { formatDate } from "@/lib/dates";

export const metadata: Metadata = { title: "Profile" };

const VERIFICATION = {
  unverified: { label: "Not verified", tone: "muted" },
  pending: { label: "In review", tone: "primary" },
  verified: { label: "Verified", tone: "success" },
  rejected: { label: "Not approved", tone: "destructive" },
} as const;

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
    <div className="flex flex-col gap-6">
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
      <section aria-labelledby="logo" className="flex flex-col gap-3 rounded-2xl bg-card p-5 ring-1 ring-foreground/10 sm:p-6">
        <h2 id="logo" className="text-lg font-semibold">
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
      <section
        id="verification"
        aria-labelledby="verification-heading"
        className="flex scroll-mt-24 flex-col gap-3 rounded-2xl bg-card p-5 ring-1 ring-foreground/10 sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="verification-heading" className="text-lg font-semibold">
            Verification
          </h2>
          <StatusPill tone={VERIFICATION[organizer.verificationStatus].tone}>{VERIFICATION[organizer.verificationStatus].label}</StatusPill>
        </div>
        {organizer.verificationStatus === "verified" ? (
          <p className="text-sm text-muted-foreground">Your profile is verified. You can request payouts from your wallet.</p>
        ) : organizer.verificationStatus === "pending" ? (
          <p className="text-sm text-muted-foreground">
            Your ID{verification ? `, sent ${formatDate(verification.createdAt, "Africa/Lagos")},` : ""} is being reviewed. We&apos;ll
            email you when we&apos;re done.
          </p>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">
              We check who you are before paying out ticket money. Send a government ID with the name on your account.
            </p>
            {organizer.verificationStatus === "rejected" && verification?.rejectionReason && (
              <p className="rounded-xl border border-destructive/40 bg-destructive/5 p-4 text-sm">
                <span className="font-semibold">Your last ID wasn&apos;t approved.</span> {verification.rejectionReason}
              </p>
            )}
            <VerificationForm />
          </>
        )}
      </section>
    </div>
  );
}

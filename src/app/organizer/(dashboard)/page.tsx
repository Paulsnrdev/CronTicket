import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { PageSkeleton } from "@/components/shared/skeletons";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getOrganizerProfileForUser } from "@/features/organizers/queries";
import { requireArea } from "@/server/session";

export const metadata: Metadata = { title: "Organizer dashboard" };

const VERIFICATION_COPY = {
  unverified: "Not verified yet. You'll be asked for verification documents before your first payout.",
  pending: "Verification documents are being reviewed.",
  verified: "Verified organizer.",
  rejected: "Verification was not approved. Contact support for details.",
} as const;

async function OrganizerDashboard() {
  const user = await requireArea("organizer");
  const profile = await getOrganizerProfileForUser(user.id);
  // An organizer role without a profile shouldn't exist; treat it as not found rather than crash.
  if (!profile) notFound();

  return (
    <div className="flex flex-col gap-8">
      <div>
        <p className="text-sm font-semibold tracking-wide text-primary uppercase">Organizer</p>
        <h1 className="mt-1 text-3xl font-bold">{profile.displayName}</h1>
      </div>

      <Card className="max-w-xl">
        <CardHeader>
          <CardTitle>Your organizer profile</CardTitle>
          <CardDescription>{VERIFICATION_COPY[profile.verificationStatus]}</CardDescription>
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
            <dt className="text-muted-foreground">Profile link</dt>
            <dd>/organizers/{profile.slug}</dd>
            <dt className="text-muted-foreground">Contact email</dt>
            <dd className="break-all">{profile.email}</dd>
            <dt className="text-muted-foreground">Phone</dt>
            <dd>{profile.phone}</dd>
          </dl>
        </CardContent>
      </Card>
    </div>
  );
}

// Reads the session behind its own boundary, so moving between pages in this area doesn't block.
export default function OrganizerDashboardPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <OrganizerDashboard />
    </Suspense>
  );
}

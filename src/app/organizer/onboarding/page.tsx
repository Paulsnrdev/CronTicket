import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";

import { FormAlert } from "@/components/shared/form-alert";
import { FormSkeleton } from "@/components/shared/skeletons";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ResendVerification } from "@/features/auth/components/resend-verification";
import { OrganizerRegistrationForm } from "@/features/organizers/components/registration-form";
import { requireArea } from "@/server/session";

export const metadata: Metadata = { title: "Become an organizer" };

async function Onboarding() {
  const user = await requireArea("account");
  if (user.role === "organizer") redirect("/organizer");
  if (user.role === "admin") notFound();

  if (!user.emailVerified) {
    return (
      <div className="flex flex-col items-start gap-4">
        <FormAlert message="Confirm your email address first. We use it to contact you about payouts and verification." />
        <ResendVerification email={user.email} />
      </div>
    );
  }
  return <OrganizerRegistrationForm defaultEmail={user.email} />;
}

export default function OrganizerOnboardingPage() {
  return (
    <Card className="mx-auto max-w-xl">
      <CardHeader>
        <CardTitle>
          <h1 className="text-2xl font-bold">Become an organizer</h1>
        </CardTitle>
        <CardDescription>
          Create events and sell tickets on CronTicket. You can add verification documents later, before
          your first payout.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Suspense fallback={<FormSkeleton fields={5} />}>
          <Onboarding />
        </Suspense>
      </CardContent>
    </Card>
  );
}

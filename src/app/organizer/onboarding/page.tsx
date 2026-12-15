import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";

import { FormAlert } from "@/components/shared/form-alert";
import { FormSkeleton } from "@/components/shared/skeletons";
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
    <main className="page-container grid flex-1 gap-12 py-12 sm:py-16 lg:grid-cols-12">
      <header className="flex flex-col gap-5 lg:col-span-5">
        <p className="eyebrow text-primary">For organizers</p>
        <h1 className="display text-5xl sm:text-6xl">Become an organizer</h1>
        <p className="text-lg text-pretty text-muted-foreground">
          Create events and sell tickets on CronTicket. You can add verification documents later, before your first
          payout.
        </p>
      </header>
      <div className="panel p-6 sm:p-8 lg:col-span-6 lg:col-start-7">
        <Suspense fallback={<FormSkeleton fields={5} />}>
          <Onboarding />
        </Suspense>
      </div>
    </main>
  );
}

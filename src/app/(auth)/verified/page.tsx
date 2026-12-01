import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { FormAlert } from "@/components/shared/form-alert";
import { FormSkeleton } from "@/components/shared/skeletons";
import { Button } from "@/components/ui/button";
import { AuthCard } from "@/features/auth/components/auth-card";
import { authErrorMessage } from "@/features/auth/messages";

export const metadata: Metadata = { title: "Email confirmation" };

// Where the emailed confirmation link lands. On success Better Auth has already signed the user in.
async function Outcome({ searchParams }: { searchParams: PageProps<"/verified">["searchParams"] }) {
  const { error } = await searchParams;

  if (typeof error === "string") {
    return (
      <div className="flex flex-col gap-6">
        <FormAlert message={authErrorMessage({ code: error })} />
        <p className="text-sm text-muted-foreground">
          Sign in and use &ldquo;Resend confirmation email&rdquo; on your account page to get a fresh link.
        </p>
        <Button size="lg" asChild>
          <Link href="/login">Sign in</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <FormAlert tone="success" message="Your email is confirmed. You're signed in." />
      <Button size="lg" asChild>
        <Link href="/account">Go to my account</Link>
      </Button>
    </div>
  );
}

export default function VerifiedPage({ searchParams }: PageProps<"/verified">) {
  return (
    <AuthCard title="Email confirmation">
      <Suspense fallback={<FormSkeleton fields={0} />}>
        <Outcome searchParams={searchParams} />
      </Suspense>
    </AuthCard>
  );
}

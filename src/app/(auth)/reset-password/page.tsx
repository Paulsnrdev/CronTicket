import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { FormAlert } from "@/components/shared/form-alert";
import { FormSkeleton } from "@/components/shared/skeletons";
import { Button } from "@/components/ui/button";
import { AuthCard } from "@/features/auth/components/auth-card";
import { ResetPasswordForm } from "@/features/auth/components/reset-password-form";
import { authErrorMessage } from "@/features/auth/messages";

export const metadata: Metadata = { title: "Choose a new password" };

type SearchParams = PageProps<"/reset-password">["searchParams"];

// Better Auth sends people here with ?token=… after checking the emailed link, or ?error=… if it's bad.
async function ResetSection({ searchParams }: { searchParams: SearchParams }) {
  const { token, error } = await searchParams;

  if (error || typeof token !== "string") {
    return (
      <div className="flex flex-col gap-6">
        <FormAlert message={authErrorMessage({ code: typeof error === "string" ? error : "INVALID_TOKEN" })} />
        <Button size="lg" asChild>
          <Link href="/forgot-password">Request a new link</Link>
        </Button>
      </div>
    );
  }
  return <ResetPasswordForm token={token} />;
}

export default function ResetPasswordPage({ searchParams }: PageProps<"/reset-password">) {
  return (
    <AuthCard title="Choose a new password">
      <Suspense fallback={<FormSkeleton />}>
        <ResetSection searchParams={searchParams} />
      </Suspense>
    </AuthCard>
  );
}

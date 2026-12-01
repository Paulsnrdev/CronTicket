import { MailIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { AuthCard } from "@/features/auth/components/auth-card";
import { ResendVerification } from "@/features/auth/components/resend-verification";

export const metadata: Metadata = { title: "Check your inbox" };

async function Resend({ searchParams }: { searchParams: PageProps<"/verify-email">["searchParams"] }) {
  const { email } = await searchParams;
  return typeof email === "string" && email ? <ResendVerification email={email} /> : null;
}

export default function VerifyEmailPage({ searchParams }: PageProps<"/verify-email">) {
  return (
    <AuthCard title="Check your inbox">
      <div className="flex flex-col gap-6">
        <div className="flex gap-3 text-muted-foreground">
          <MailIcon className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
          <p>
            We&apos;ve sent you an email with a link to confirm your address. It expires in 24 hours.
            Check your spam folder if it isn&apos;t there in a minute.
          </p>
        </div>
        <Suspense fallback={<Skeleton className="h-8 w-48" />}>
          <Resend searchParams={searchParams} />
        </Suspense>
        <Link href="/login" className="text-sm text-primary underline-offset-4 hover:underline">
          Back to sign in
        </Link>
      </div>
    </AuthCard>
  );
}

import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { FormSkeleton } from "@/components/shared/skeletons";
import { AuthCard } from "@/features/auth/components/auth-card";
import { RegisterForm } from "@/features/auth/components/register-form";
import { googleSignInEnabled } from "@/server/auth";

export const metadata: Metadata = { title: "Create account" };

async function RegisterSection() {
  await connection();
  return <RegisterForm googleEnabled={googleSignInEnabled()} />;
}

export default function RegisterPage() {
  return (
    <AuthCard title="Create your account" description="Buy tickets faster and keep them all in one place.">
      <Suspense fallback={<FormSkeleton fields={3} />}>
        <RegisterSection />
      </Suspense>
    </AuthCard>
  );
}

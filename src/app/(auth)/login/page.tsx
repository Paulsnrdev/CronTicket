import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { FormSkeleton } from "@/components/shared/skeletons";
import { AuthCard } from "@/features/auth/components/auth-card";
import { LoginForm } from "@/features/auth/components/login-form";
import { googleSignInEnabled } from "@/server/auth";

export const metadata: Metadata = { title: "Sign in" };

async function LoginSection() {
  await connection();
  return <LoginForm googleEnabled={googleSignInEnabled()} />;
}

export default function LoginPage() {
  return (
    <AuthCard title="Sign in" description="Welcome back. Sign in to see your tickets and events.">
      <Suspense fallback={<FormSkeleton />}>
        <LoginSection />
      </Suspense>
    </AuthCard>
  );
}

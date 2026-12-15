import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { LogoMark } from "@/components/shared/logo-mark";
import { FormSkeleton } from "@/components/shared/skeletons";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { AdminSignInForm } from "@/features/admin/components/admin-sign-in-form";
import { env } from "@/lib/env";
import { getCurrentUser } from "@/server/session";

export const metadata: Metadata = { title: "Admin sign-in", robots: { index: false, follow: false } };

async function SignIn() {
  await connection();
  if (!env().ADMIN_EMAIL) notFound();
  if ((await getCurrentUser())?.role === "admin") redirect("/ocean");
  return <AdminSignInForm />;
}

// Password only: the account is fixed by ADMIN_EMAIL (features/admin/sign-in.ts).
export default function AdminSignInPage() {
  return (
    <main className="dark flex flex-1 items-center justify-center px-4 py-16">
      <Card className="w-full max-w-sm">
        <CardHeader className="items-center gap-3 text-center">
          <LogoMark className="size-8" />
          <h1 className="text-lg font-semibold">CronTicket</h1>
          <p className="eyebrow text-primary">Admin console</p>
        </CardHeader>
        <CardContent>
          <Suspense fallback={<FormSkeleton />}>
            <SignIn />
          </Suspense>
        </CardContent>
      </Card>
    </main>
  );
}

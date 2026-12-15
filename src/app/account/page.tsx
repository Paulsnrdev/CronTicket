import { BadgeCheckIcon, CircleAlertIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { PageSkeleton } from "@/components/shared/skeletons";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ResendVerification } from "@/features/auth/components/resend-verification";
import { SignOutButton } from "@/features/auth/components/sign-out-button";
import { requireArea } from "@/server/session";

export const metadata: Metadata = { title: "My account" };

async function Account() {
  const user = await requireArea("account");
  const firstName = user.name.split(" ")[0];

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-bold">Hi, {firstName}</h1>
        <SignOutButton />
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Your details</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
              <dt className="text-muted-foreground">Name</dt>
              <dd>{user.name}</dd>
              <dt className="text-muted-foreground">Email</dt>
              <dd className="break-all">{user.email}</dd>
            </dl>
            {user.emailVerified ? (
              <p className="flex items-center gap-2 text-sm">
                <BadgeCheckIcon className="size-4 text-primary" aria-hidden />
                Email confirmed
              </p>
            ) : (
              <div className="flex flex-col items-start gap-3">
                <p className="flex items-center gap-2 text-sm text-destructive">
                  <CircleAlertIcon className="size-4" aria-hidden />
                  Email not confirmed yet
                </p>
                <ResendVerification email={user.email} />
              </div>
            )}
          </CardContent>
        </Card>

        {user.role === "attendee" && (
          <Card>
            <CardHeader>
              <CardTitle>Run events?</CardTitle>
              <CardDescription>
                Sell tickets, manage attendees and get paid out to your Nigerian bank account.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild>
                <Link href="/organizer/onboarding">Become an organizer</Link>
              </Button>
            </CardContent>
          </Card>
        )}
        {user.role === "organizer" && (
          <Card>
            <CardHeader>
              <CardTitle>Organizer dashboard</CardTitle>
              <CardDescription>Manage your organizer profile and events.</CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild>
                <Link href="/organizer">Open dashboard</Link>
              </Button>
            </CardContent>
          </Card>
        )}
        {user.role === "admin" && (
          <Card>
            <CardHeader>
              <CardTitle>Administration</CardTitle>
              <CardDescription>Platform overview and management.</CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild>
                <Link href="/ocean">Open admin</Link>
              </Button>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}

// Reads the session behind its own boundary, so moving between pages in this area doesn't block.
export default function AccountPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Account />
    </Suspense>
  );
}

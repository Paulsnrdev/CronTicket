import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { PageSkeleton } from "@/components/shared/skeletons";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getDb } from "@/db";
import { salesByEvent } from "@/features/analytics/queries";
import { EventStatusBadge } from "@/features/events/components/status-badge";
import { getOrganizerProfileForUser } from "@/features/organizers/queries";
import { formatDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { requireArea } from "@/server/session";

export const metadata: Metadata = { title: "Organizer dashboard" };

const VERIFICATION_COPY = {
  unverified: "Not verified yet. Send your ID to get verified before your first payout.",
  pending: "Your verification documents are being reviewed.",
  verified: "Verified organizer.",
  rejected: "Your verification wasn't approved. See why and send new documents.",
} as const;

async function OrganizerDashboard() {
  const user = await requireArea("organizer");
  const profile = await getOrganizerProfileForUser(user.id);
  // An organizer role without a profile shouldn't exist; treat it as not found rather than crash.
  if (!profile) notFound();
  const events = await salesByEvent(getDb(), profile.id);
  const totals = events.reduce(
    (sum, event) => ({ netMinor: sum.netMinor + event.netMinor, grossMinor: sum.grossMinor + event.grossMinor, orders: sum.orders + event.orders }),
    { netMinor: 0, grossMinor: 0, orders: 0 },
  );

  return (
    <div className="flex flex-col gap-8">
      <div>
        <p className="text-sm font-semibold tracking-wide text-primary uppercase">Organizer</p>
        <h1 className="mt-1 text-3xl font-bold">{profile.displayName}</h1>
      </div>

      {events.length > 0 && (
        <section aria-labelledby="sales" className="flex flex-col gap-4">
          <h2 id="sales" className="text-xl font-semibold">
            Sales across your events
          </h2>
          <dl className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border p-4">
              <dt className="text-sm text-muted-foreground">Your earnings</dt>
              <dd className="mt-1 text-2xl font-semibold">{formatMoney(totals.netMinor)}</dd>
            </div>
            <div className="rounded-xl border p-4">
              <dt className="text-sm text-muted-foreground">Gross ticket sales</dt>
              <dd className="mt-1 text-2xl font-semibold">{formatMoney(totals.grossMinor)}</dd>
            </div>
            <div className="rounded-xl border p-4">
              <dt className="text-sm text-muted-foreground">Orders</dt>
              <dd className="mt-1 text-2xl font-semibold">{totals.orders.toLocaleString("en-NG")}</dd>
            </div>
          </dl>
          <ul className="flex flex-col divide-y rounded-xl border">
            {events.map((event) => (
              <li key={event.id}>
                <Link
                  href={`/organizer/events/${event.id}/analytics`}
                  className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 p-4 text-sm hover:bg-muted"
                >
                  <span className="flex min-w-0 flex-col">
                    <span className="font-medium">{event.title}</span>
                    <span className="text-muted-foreground">{formatDate(event.startsAt, event.timezone)}</span>
                  </span>
                  <span className="flex items-center gap-3">
                    <span className="text-right tabular-nums">
                      <span className="block font-medium">{formatMoney(event.netMinor)}</span>
                      <span className="block text-muted-foreground">
                        {event.orders.toLocaleString("en-NG")} {event.orders === 1 ? "order" : "orders"}
                      </span>
                    </span>
                    <EventStatusBadge status={event.status} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Card className="max-w-xl">
        <CardHeader>
          <CardTitle>Your organizer profile</CardTitle>
          <CardDescription>
            {VERIFICATION_COPY[profile.verificationStatus]}{" "}
            {(profile.verificationStatus === "unverified" || profile.verificationStatus === "rejected") && (
              <Link href="/organizer/profile#verification" className="font-medium text-primary hover:underline">
                Get verified
              </Link>
            )}
          </CardDescription>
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

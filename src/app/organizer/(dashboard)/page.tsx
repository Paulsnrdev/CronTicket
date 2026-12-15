import { ArrowUpRightIcon, CalendarPlusIcon, CalendarRangeIcon, ShieldAlertIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { PageSkeleton } from "@/components/shared/skeletons";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db";
import { Stat } from "@/features/analytics/components/stat";
import { salesByEvent } from "@/features/analytics/queries";
import { EventStatusBadge } from "@/features/events/components/status-badge";
import { getOrganizerProfileForUser } from "@/features/organizers/queries";
import { formatDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { requireArea } from "@/server/session";

export const metadata: Metadata = { title: "Organizer dashboard" };

const VERIFICATION_COPY = {
  unverified: "Not verified yet. Send your ID to get verified before your first payout.",
  pending: "Your ID is being reviewed.",
  verified: "Verified organizer.",
  rejected: "Your verification wasn't approved. See why and send it again.",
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
  const now = new Date();
  const live = events.filter((event) => event.status === "published" && event.startsAt > now).length;
  const needsVerification = profile.verificationStatus === "unverified" || profile.verificationStatus === "rejected";

  return (
    <div className="flex flex-col gap-10">
      <PageHeader
        eyebrow="Overview"
        title={profile.displayName}
        description="Sales across all your events, and what needs your attention."
        actions={
          <>
            <Button asChild variant="outline">
              <Link href={`/organizers/${profile.slug}`}>
                Public page
                <ArrowUpRightIcon aria-hidden />
              </Link>
            </Button>
            <Button asChild className="lg:hidden">
              <Link href="/organizer/events/new">
                <CalendarPlusIcon aria-hidden />
                New event
              </Link>
            </Button>
          </>
        }
      />

      {profile.verificationStatus !== "verified" && (
        <Alert variant={needsVerification ? "warning" : "default"}>
          <ShieldAlertIcon aria-hidden />
          <AlertDescription className="text-foreground">
            {VERIFICATION_COPY[profile.verificationStatus]}{" "}
            {needsVerification && (
              <Link href="/organizer/profile#verification" className="font-semibold">
                Get verified
              </Link>
            )}
          </AlertDescription>
        </Alert>
      )}

      {events.length === 0 ? (
        <EmptyState
          icon={CalendarRangeIcon}
          title="Create your first event"
          action={
            <Button asChild>
              <Link href="/organizer/events/new">
                <CalendarPlusIcon aria-hidden />
                New event
              </Link>
            </Button>
          }
        >
          It stays a private draft until you add tickets and submit it for review. Your sales will show here.
        </EmptyState>
      ) : (
        <>
          <section aria-labelledby="totals-heading" className="flex flex-col gap-4">
            <h2 id="totals-heading" className="sr-only">
              Totals
            </h2>
            <dl className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <Stat label="Your earnings" value={formatMoney(totals.netMinor)} />
              <Stat label="Gross ticket sales" value={formatMoney(totals.grossMinor)} />
              <Stat label="Orders" value={totals.orders.toLocaleString("en-NG")} />
              <Stat label="Upcoming live events" value={live.toLocaleString("en-NG")} note={`${events.length} events in total`} />
            </dl>
          </section>

          <section aria-labelledby="events-heading" className="flex flex-col gap-4">
            <div className="flex items-baseline justify-between gap-4">
              <h2 id="events-heading" className="text-lg font-semibold">
                Sales by event
              </h2>
              <Link href="/organizer/events" className="text-sm font-medium hover:text-primary">
                Manage events
              </Link>
            </div>
            <div className="panel overflow-x-auto">
              <table className="w-full min-w-xl text-left text-sm">
                <thead className="border-b bg-muted/50 text-xs text-muted-foreground">
                  <tr>
                    <th scope="col" className="px-5 py-3 font-medium">
                      Event
                    </th>
                    <th scope="col" className="px-5 py-3 font-medium">
                      Status
                    </th>
                    <th scope="col" className="px-5 py-3 text-right font-medium">
                      Orders
                    </th>
                    <th scope="col" className="px-5 py-3 text-right font-medium">
                      Earnings
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {events.map((event) => (
                    <tr key={event.id} className="hover:bg-muted/40">
                      <td className="px-5 py-3.5">
                        <Link href={`/organizer/events/${event.id}/analytics`} className="font-medium hover:text-primary">
                          {event.title}
                        </Link>
                        <span className="block text-muted-foreground">{formatDate(event.startsAt, event.timezone)}</span>
                      </td>
                      <td className="px-5 py-3.5">
                        <EventStatusBadge status={event.status} />
                      </td>
                      <td className="px-5 py-3.5 text-right tabular-nums">{event.orders.toLocaleString("en-NG")}</td>
                      <td className="px-5 py-3.5 text-right font-medium tabular-nums">{formatMoney(event.netMinor)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      <section aria-labelledby="profile-heading" className="flex flex-col gap-4">
        <h2 id="profile-heading" className="text-lg font-semibold">
          Organizer profile
        </h2>
        <dl className="panel grid gap-x-8 gap-y-3 p-5 text-sm sm:grid-cols-[auto_1fr]">
          <dt className="text-muted-foreground">Profile link</dt>
          <dd>
            <Link href={`/organizers/${profile.slug}`} className="hover:text-primary">
              /organizers/{profile.slug}
            </Link>
          </dd>
          <dt className="text-muted-foreground">Contact email</dt>
          <dd className="break-all">{profile.email}</dd>
          <dt className="text-muted-foreground">Phone</dt>
          <dd>{profile.phone}</dd>
          <dt className="text-muted-foreground">Verification</dt>
          <dd>{VERIFICATION_COPY[profile.verificationStatus]}</dd>
        </dl>
      </section>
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

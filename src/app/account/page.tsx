import { BadgeCheckIcon, BellIcon, CircleAlertIcon, ReceiptIcon, SettingsIcon, TicketIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { PageSkeleton } from "@/components/shared/skeletons";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db";
import { ResendVerification } from "@/features/auth/components/resend-verification";
import { SignOutButton } from "@/features/auth/components/sign-out-button";
import { getUnreadCount } from "@/features/notifications/unread";
import { NextUp } from "@/features/tickets/components/next-up";
import { listMyTickets } from "@/features/tickets/queries";
import { requireArea } from "@/server/session";

export const metadata: Metadata = { title: "My account" };

async function Account() {
  const user = await requireArea("account");
  const firstName = user.name.split(" ")[0];
  const [upcoming, unread] = await Promise.all([listMyTickets(getDb(), user.id, "upcoming", new Date()), getUnreadCount(user.id)]);
  const ticketCount = upcoming.reduce((sum, group) => sum + group.tickets.length, 0);

  const tiles = [
    {
      href: "/account/tickets",
      icon: TicketIcon,
      label: "My tickets",
      detail: ticketCount === 0 ? "None upcoming" : `${ticketCount} upcoming`,
    },
    { href: "/account/orders", icon: ReceiptIcon, label: "Orders", detail: "Payments and refunds" },
    {
      href: "/account/notifications",
      icon: BellIcon,
      label: "Notifications",
      detail: unread === 0 ? "All caught up" : `${unread} unread`,
    },
    { href: "/account/settings", icon: SettingsIcon, label: "Settings", detail: "Profile and password" },
  ];

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">Hi, {firstName}</h1>
          <p className="text-muted-foreground">
            {upcoming.length === 0 ? "No events coming up yet." : "Here's what's coming up."}
          </p>
        </div>
        <SignOutButton />
      </div>

      {upcoming.length > 0 ? (
        <NextUp group={upcoming[0]} />
      ) : (
        <section className="flex flex-col items-start gap-3 rounded-2xl bg-card p-6 ring-1 ring-foreground/10">
          <h2 className="text-xl font-bold">Find your next event</h2>
          <p className="text-sm text-muted-foreground">Tickets you buy show up here, with a QR code ready for the door.</p>
          <Button asChild>
            <Link href="/events">Explore events</Link>
          </Button>
        </section>
      )}

      <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Your account">
        {tiles.map(({ href, icon: Icon, label, detail }) => (
          <li key={href}>
            <Link
              href={href}
              className="flex h-full flex-col items-start gap-3 rounded-2xl bg-card p-4 ring-1 ring-foreground/10 transition-shadow hover:shadow-md sm:flex-row sm:items-center"
            >
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-muted">
                <Icon className="size-5 text-primary" aria-hidden />
              </span>
              <span className="flex min-w-0 flex-col">
                <span className="font-semibold">{label}</span>
                <span className="text-sm text-muted-foreground">{detail}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>

      <div className="grid gap-4 md:grid-cols-2">
        <section aria-labelledby="details-heading" className="flex flex-col gap-4 rounded-2xl bg-card p-5 ring-1 ring-foreground/10">
          <h2 id="details-heading" className="font-bold">
            Your details
          </h2>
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
        </section>

        {user.role === "attendee" && (
          <RoleCard title="Run events?" detail="Sell tickets, manage attendees and get paid out to your Nigerian bank account." href="/organizer/onboarding" action="Become an organizer" />
        )}
        {user.role === "organizer" && (
          <RoleCard title="Organizer dashboard" detail="Manage your organizer profile and events." href="/organizer" action="Open dashboard" />
        )}
        {user.role === "admin" && (
          <RoleCard title="Administration" detail="Platform overview and management." href="/ocean" action="Open admin" />
        )}
      </div>
    </div>
  );
}

function RoleCard({ title, detail, href, action }: { title: string; detail: string; href: string; action: string }) {
  return (
    <section className="flex flex-col items-start gap-3 rounded-2xl bg-card p-5 ring-1 ring-foreground/10">
      <h2 className="font-bold">{title}</h2>
      <p className="text-sm text-muted-foreground">{detail}</p>
      <Button asChild variant="outline">
        <Link href={href}>{action}</Link>
      </Button>
    </section>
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

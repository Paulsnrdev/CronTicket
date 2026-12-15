import { ArrowRightIcon, BadgeCheckIcon, CircleAlertIcon, TicketIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { PageSkeleton } from "@/components/shared/skeletons";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { getDb } from "@/db";
import { ResendVerification } from "@/features/auth/components/resend-verification";
import { SignOutButton } from "@/features/auth/components/sign-out-button";
import { EventBanner } from "@/features/discovery/components/event-banner";
import { EventRail } from "@/features/discovery/components/event-grid";
import { getUpcomingEvents } from "@/features/discovery/queries";
import { OrderStatusBadge } from "@/features/orders/components/order-status-badge";
import { listMyOrders } from "@/features/orders/queries";
import { listMyTickets } from "@/features/tickets/queries";
import { formatDate, formatEventRange } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { requireArea, type CurrentUser } from "@/server/session";

export const metadata: Metadata = { title: "My account" };

async function Account() {
  const user = await requireArea("account");
  const db = getDb();
  const now = new Date();
  const [upcoming, orders] = await Promise.all([listMyTickets(db, user.id, "upcoming", now), listMyOrders(db, user.id)]);
  const [next, ...later] = upcoming;
  const firstName = user.name.split(" ")[0];

  return (
    <div className="flex flex-col gap-14">
      <PageHeader
        eyebrow="My account"
        title={`Hi, ${firstName}`}
        description={
          next ? "Your next event is below. Open the ticket at the door." : "Your tickets and orders live here once you book."
        }
      />

      <section aria-labelledby="next-heading" className="flex flex-col gap-5">
        <h2 id="next-heading" className="text-lg font-semibold">
          Next up
        </h2>
        {next ? (
          <article className="dark grid overflow-hidden rounded-xl sm:grid-cols-[minmax(0,2fr)_3fr]">
            <EventBanner bannerUrl={next.event.bannerUrl} categorySlug="" sizes="(min-width: 640px) 320px, 100vw" className="aspect-video sm:aspect-auto sm:h-full" />
            <div className="flex flex-col gap-4 p-6 sm:p-8">
              <p className="eyebrow text-primary">{formatEventRange(next.event.startsAt, next.event.endsAt, next.event.timezone)}</p>
              <h3 className="display text-4xl">{next.event.title}</h3>
              <p className="text-muted-foreground">
                {next.event.format === "online" ? "Online" : [next.event.venueName, next.event.city].filter(Boolean).join(", ")} ·{" "}
                {next.tickets.length} {next.tickets.length === 1 ? "ticket" : "tickets"}
              </p>
              <div className="mt-auto flex flex-wrap gap-3 pt-2">
                <Button asChild size="lg">
                  <Link href={next.tickets.length === 1 ? `/account/tickets/${next.tickets[0].id}` : "/account/tickets"}>
                    <TicketIcon aria-hidden />
                    Show {next.tickets.length === 1 ? "ticket" : "tickets"}
                  </Link>
                </Button>
                <Button asChild size="lg" variant="outline">
                  <Link href={`/events/${next.event.slug}`}>Event details</Link>
                </Button>
              </div>
            </div>
          </article>
        ) : (
          <EmptyState
            icon={TicketIcon}
            title="No upcoming tickets"
            action={
              <Button asChild>
                <Link href="/events">Find events</Link>
              </Button>
            }
          >
            Bought tickets without signing in? They appear here once you&apos;ve confirmed this account&apos;s email, as long as you
            used the same email at checkout.
          </EmptyState>
        )}
        {later.length > 0 && (
          <ul className="flex flex-col divide-y border-y">
            {later.slice(0, 3).map(({ event, tickets }) => (
              <li key={event.id}>
                <Link href="/account/tickets" className="flex items-center justify-between gap-4 py-4 hover:text-primary">
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate font-medium">{event.title}</span>
                    <span className="text-sm text-muted-foreground">{formatEventRange(event.startsAt, event.endsAt, event.timezone)}</span>
                  </span>
                  <span className="shrink-0 text-sm text-muted-foreground">
                    {tickets.length} {tickets.length === 1 ? "ticket" : "tickets"}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="grid gap-10 xl:grid-cols-2">
        <section aria-labelledby="orders-heading" className="flex flex-col gap-5">
          <div className="flex items-baseline justify-between gap-4">
            <h2 id="orders-heading" className="text-lg font-semibold">
              Recent orders
            </h2>
            {orders.length > 0 && (
              <Link href="/account/orders" className="flex items-center gap-1 text-sm font-medium hover:text-primary">
                All orders
                <ArrowRightIcon className="size-4" aria-hidden />
              </Link>
            )}
          </div>
          {orders.length === 0 ? (
            <p className="text-sm text-muted-foreground">No orders yet.</p>
          ) : (
            <ul className="panel divide-y">
              {orders.slice(0, 3).map((order) => (
                <li key={order.id} className="flex items-center justify-between gap-4 px-5 py-4">
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate font-medium">{order.event.title}</span>
                    <span className="text-sm text-muted-foreground">
                      <span className="font-mono">{order.reference}</span> · {formatDate(order.createdAt, "Africa/Lagos")}
                    </span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-1">
                    <span className="text-sm font-semibold tabular-nums">
                      {order.totalMinor === 0 ? "Free" : formatMoney(order.totalMinor, order.currency)}
                    </span>
                    <OrderStatusBadge status={order.status} />
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <Details user={user} />
      </div>

      <Suspense fallback={<Skeleton className="h-64" />}>
        <Recommendations />
      </Suspense>

      <div className="border-t pt-8">
        <SignOutButton />
      </div>
    </div>
  );
}

function Details({ user }: { user: CurrentUser }) {
  return (
    <section aria-labelledby="details-heading" className="flex flex-col gap-5">
      <div className="flex items-baseline justify-between gap-4">
        <h2 id="details-heading" className="text-lg font-semibold">
          Your details
        </h2>
        <Link href="/account/settings" className="flex items-center gap-1 text-sm font-medium hover:text-primary">
          Edit
          <ArrowRightIcon className="size-4" aria-hidden />
        </Link>
      </div>
      <div className="panel flex flex-col gap-4 p-5">
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
          <dt className="text-muted-foreground">Name</dt>
          <dd>{user.name}</dd>
          <dt className="text-muted-foreground">Email</dt>
          <dd className="break-all">{user.email}</dd>
        </dl>
        {user.emailVerified ? (
          <p className="flex items-center gap-2 text-sm">
            <BadgeCheckIcon className="size-4 text-success" aria-hidden />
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
        {user.role === "attendee" && (
          <p className="border-t pt-4 text-sm text-muted-foreground">
            Run events?{" "}
            <Link href="/organizer/onboarding" className="font-medium text-primary hover:underline">
              Become an organizer
            </Link>{" "}
            to sell tickets and get paid out to your Nigerian bank account.
          </p>
        )}
        {user.role === "organizer" && (
          <Button asChild variant="outline" className="self-start">
            <Link href="/organizer">Open organizer dashboard</Link>
          </Button>
        )}
        {user.role === "admin" && (
          <Button asChild variant="outline" className="self-start">
            <Link href="/ocean">Open admin</Link>
          </Button>
        )}
      </div>
    </section>
  );
}

// What's coming up on CronTicket: the public "coming up soon" list, shared with the homepage.
async function Recommendations() {
  const events = await getUpcomingEvents();
  if (events.length === 0) return null;
  return (
    <section aria-labelledby="recommended-heading" className="flex flex-col gap-6">
      <div className="flex items-baseline justify-between gap-4">
        <h2 id="recommended-heading" className="text-lg font-semibold">
          Coming up on CronTicket
        </h2>
        <Link href="/events" className="flex items-center gap-1 text-sm font-medium hover:text-primary">
          Explore
          <ArrowRightIcon className="size-4" aria-hidden />
        </Link>
      </div>
      <EventRail events={events} />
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

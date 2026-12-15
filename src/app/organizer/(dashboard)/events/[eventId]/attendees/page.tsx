import { ArrowLeftIcon, DownloadIcon, GiftIcon, UsersIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";

import { EmptyState } from "@/components/shared/empty-state";
import { PageSkeleton } from "@/components/shared/skeletons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { getDb } from "@/db";
import { ATTENDEES_PER_PAGE, attendeeSummary, listAttendees } from "@/features/attendees/queries";
import { readAttendeeFilters, type AttendeeFilters } from "@/features/attendees/schemas";
import { getOrganizerEvent } from "@/features/events/queries";
import { requireOrganizer } from "@/features/organizers/queries";
import { formatDate, formatTime } from "@/lib/dates";

export const metadata: Metadata = { title: "Attendees" };

type Props = PageProps<"/organizer/events/[eventId]/attendees">;

export default function AttendeesPage(props: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Attendees params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}

// The filters as a query string, without the defaults, for links and the CSV export.
function query(filters: Partial<AttendeeFilters>) {
  const params = new URLSearchParams();
  if (filters.q) params.set("q", filters.q);
  if (filters.tier) params.set("tier", filters.tier);
  if (filters.show && filters.show !== "valid") params.set("show", filters.show);
  if (filters.kind && filters.kind !== "all") params.set("kind", filters.kind);
  if (filters.page && filters.page > 1) params.set("page", String(filters.page));
  const text = params.toString();
  return text ? `?${text}` : "";
}

async function Attendees({ params, searchParams }: Props) {
  const { organizer } = await requireOrganizer();
  const id = z.uuid().safeParse((await params).eventId);
  if (!id.success) notFound();
  const filters = readAttendeeFilters(await searchParams);
  const db = getDb();
  const [event, summary, list] = await Promise.all([
    getOrganizerEvent(db, organizer.id, id.data),
    attendeeSummary(db, organizer.id, id.data),
    listAttendees(db, organizer.id, id.data, filters),
  ]);
  if (!event) notFound();

  const totals = summary.reduce((sum, tier) => ({ tickets: sum.tickets + tier.tickets, checkedIn: sum.checkedIn + tier.checkedIn }), { tickets: 0, checkedIn: 0 });
  const canGive = event.status === "published" && event.endsAt > new Date();
  const pages = Math.max(1, Math.ceil(list.total / ATTENDEES_PER_PAGE));
  const base = `/organizer/events/${event.id}/attendees`;
  const filtered = Boolean(filters.q || filters.tier || filters.show !== "valid" || filters.kind !== "all");
  const when = (date: Date) => `${formatDate(date, event.timezone)}, ${formatTime(date, event.timezone)}`;

  return (
    <div className="flex flex-col gap-6">
      <Link href={`/organizer/events/${event.id}`} className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeftIcon className="size-4" aria-hidden />
        {event.title}
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold text-balance sm:text-3xl">Attendees</h1>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline">
            <a href={`/api/v1/organizer/events/${event.id}/attendees.csv${query({ ...filters, page: 1 })}`} download>
              <DownloadIcon aria-hidden />
              Export CSV
            </a>
          </Button>
          {canGive && (
            <Button asChild>
              <Link href={`${base}/complimentary`}>
                <GiftIcon aria-hidden />
                Send complimentary tickets
              </Link>
            </Button>
          )}
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border p-4 bg-card">
          <dt className="text-sm text-muted-foreground">Tickets</dt>
          <dd className="text-2xl font-semibold">{totals.tickets.toLocaleString("en-NG")}</dd>
        </div>
        <div className="rounded-xl border p-4 bg-card">
          <dt className="text-sm text-muted-foreground">Checked in</dt>
          <dd className="text-2xl font-semibold">
            {totals.checkedIn.toLocaleString("en-NG")}
            {totals.tickets > 0 && <span className="ml-1 text-sm font-normal text-muted-foreground">({Math.round((totals.checkedIn / totals.tickets) * 100)}%)</span>}
          </dd>
        </div>
        {summary.map((tier) => (
          <div key={tier.tierId} className="rounded-xl border p-4 bg-card">
            <dt className="truncate text-sm text-muted-foreground">{tier.name}</dt>
            <dd className="text-2xl font-semibold">
              {tier.checkedIn.toLocaleString("en-NG")}
              <span className="text-sm font-normal text-muted-foreground"> / {tier.tickets.toLocaleString("en-NG")} in</span>
            </dd>
            {tier.complimentary > 0 && <dd className="text-xs text-muted-foreground">{tier.complimentary.toLocaleString("en-NG")} complimentary</dd>}
          </div>
        ))}
      </dl>

      <form method="get" action={base} className="grid gap-3 rounded-xl border p-4 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr_auto] lg:items-end bg-card">
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Search
          <Input name="q" type="search" defaultValue={filters.q} placeholder="Name, email, ticket code or order" />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Ticket type
          <NativeSelect name="tier" defaultValue={filters.tier ?? ""}>
            <option value="">All types</option>
            {summary.map((tier) => (
              <option key={tier.tierId} value={tier.tierId}>
                {tier.name}
              </option>
            ))}
          </NativeSelect>
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Check-in
          <NativeSelect name="show" defaultValue={filters.show}>
            <option value="valid">All valid tickets</option>
            <option value="checked_in">Checked in</option>
            <option value="waiting">Not checked in</option>
            <option value="void">Cancelled or refunded</option>
          </NativeSelect>
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Source
          <NativeSelect name="kind" defaultValue={filters.kind}>
            <option value="all">Paid and complimentary</option>
            <option value="paid">Bought</option>
            <option value="complimentary">Complimentary</option>
          </NativeSelect>
        </label>
        <div className="flex gap-2">
          <Button type="submit">Filter</Button>
          {filtered && (
            <Button asChild variant="ghost">
              <Link href={base}>Clear</Link>
            </Button>
          )}
        </div>
      </form>

      {list.rows.length === 0 ? (
        <EmptyState icon={UsersIcon} title={filtered ? "No attendees match these filters" : "No attendees yet"}>
          {filtered ? "Try a different search, or clear the filters." : "Tickets appear here as soon as they're bought or sent."}
        </EmptyState>
      ) : (
        <>
          <p className="text-sm text-muted-foreground" aria-live="polite">
            {list.total.toLocaleString("en-NG")} {list.total === 1 ? "ticket" : "tickets"}
          </p>
          <ul className="flex flex-col divide-y rounded-xl border bg-card overflow-hidden">
            {list.rows.map((row) => (
              <li key={row.id} className="grid gap-1 p-4 text-sm sm:grid-cols-[1fr_auto] sm:gap-4">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="font-medium">
                    {row.holderName}
                    <span className="font-normal text-muted-foreground"> · {row.holderEmail}</span>
                  </span>
                  <span className="text-muted-foreground">
                    {row.tierName} · <span className="font-mono">{row.code}</span> · order {row.reference}
                    {row.isComplimentary && " · complimentary"}
                    {row.buyerEmail.toLowerCase() !== row.holderEmail.toLowerCase() && ` · bought by ${row.buyerName}`}
                  </span>
                </div>
                <span className="text-muted-foreground sm:text-right">
                  {row.status !== "valid" ? (
                    <span className="font-medium text-destructive">{row.status === "refunded" ? "Refunded" : "Cancelled"}</span>
                  ) : row.checkedInAt ? (
                    <>
                      <span className="font-medium text-foreground">Checked in</span>
                      <span className="block">{when(row.checkedInAt)}</span>
                    </>
                  ) : (
                    "Not checked in"
                  )}
                </span>
              </li>
            ))}
          </ul>
          {pages > 1 && (
            <nav aria-label="Pages" className="flex items-center justify-between gap-4 text-sm">
              {filters.page > 1 ? (
                <Button asChild variant="outline" size="sm">
                  <Link href={`${base}${query({ ...filters, page: filters.page - 1 })}`}>Previous</Link>
                </Button>
              ) : (
                <span />
              )}
              <span className="text-muted-foreground">
                Page {filters.page} of {pages}
              </span>
              {filters.page < pages ? (
                <Button asChild variant="outline" size="sm">
                  <Link href={`${base}${query({ ...filters, page: filters.page + 1 })}`}>Next</Link>
                </Button>
              ) : (
                <span />
              )}
            </nav>
          )}
        </>
      )}
    </div>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { ActionButton } from "@/components/shared/action-button";
import { PageSkeleton } from "@/components/shared/skeletons";
import { StatusPill } from "@/components/shared/status-pill";
import { getDb } from "@/db";
import { addCategoryAction, moveCategoryAction, renameCategoryAction, setCategoryActiveAction, setFeaturedAction } from "@/features/admin/actions";
import { CategoryForm } from "@/features/admin/components/category-form";
import { FeeSettingsForm } from "@/features/admin/components/fee-settings-form";
import { getAdminSettings, listAllCategories, listFeaturedEvents } from "@/features/admin/settings";
import { EventStatusBadge } from "@/features/events/components/status-badge";
import { formatDate, formatTime } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { requireArea } from "@/server/session";

export const metadata: Metadata = { title: "Platform settings" };

const TZ = "Africa/Lagos";

export default function AdminSettingsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Settings />
    </Suspense>
  );
}

async function Settings() {
  await requireArea("admin");
  const db = getDb();
  const [settings, categories, featured] = await Promise.all([getAdminSettings(db), listAllCategories(db), listFeaturedEvents(db)]);
  // ₦10,000 ticket, to make the commission concrete.
  const example = Math.round((1_000_000 * settings.commissionBps) / 10_000) + settings.commissionFlatMinor;

  return (
    <div className="flex flex-col gap-10">
      <h1 className="text-3xl font-bold">Platform settings</h1>

      <section aria-labelledby="fees" className="flex flex-col gap-4">
        <div>
          <h2 id="fees" className="text-lg font-semibold">
            Commission and settlement
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Now: {settings.commissionBps / 100}% + {formatMoney(settings.commissionFlatMinor)} per paid ticket ({formatMoney(example)} on a ₦10,000
            ticket), paid out after {settings.settlementDays} business {settings.settlementDays === 1 ? "day" : "days"}.
            {settings.lastChange &&
              ` Last changed ${formatDate(settings.lastChange.updatedAt, TZ)}, ${formatTime(settings.lastChange.updatedAt, TZ)}${settings.lastChange.name ? ` by ${settings.lastChange.name}` : ""}.`}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            A new commission applies to new checkouts on every event straight away; orders already placed keep theirs. A new
            settlement period also applies to sales still pending. Paystack&apos;s processing fee follows their published rates and
            isn&apos;t set here.
          </p>
        </div>
        <div className="rounded-2xl bg-card p-5 ring-1 ring-foreground/10 sm:p-6">
          <FeeSettingsForm
            defaults={{
              commissionPercent: String(settings.commissionBps / 100),
              commissionFlat: String(settings.commissionFlatMinor / 100),
              settlementDays: String(settings.settlementDays),
            }}
          />
        </div>
      </section>

      <section aria-labelledby="categories" className="flex flex-col gap-4">
        <div>
          <h2 id="categories" className="text-lg font-semibold">
            Categories
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Shown in this order in the search filters and the event form. Hiding a category takes it out of both; events already
            in it keep it. Renaming keeps its link.
          </p>
        </div>
        <ul className="flex flex-col divide-y overflow-hidden rounded-2xl bg-card ring-1 ring-foreground/10">
          {categories.map((category, index) => (
            <li key={category.id} className="flex flex-col gap-3 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="flex flex-col gap-0.5">
                  <span className="font-medium">
                    {category.name}
                    {!category.isActive && (
                      <span className="ml-2">
                        <StatusPill>Hidden</StatusPill>
                      </span>
                    )}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {category.slug} · {category.events} {category.events === 1 ? "event" : "events"}
                  </span>
                </span>
                <div className="flex flex-wrap gap-2">
                  {index > 0 && (
                    <ActionButton action={moveCategoryAction.bind(null, category.id, "up")} label="Move up" pendingLabel="Moving…" size="sm" variant="ghost" />
                  )}
                  {index < categories.length - 1 && (
                    <ActionButton action={moveCategoryAction.bind(null, category.id, "down")} label="Move down" pendingLabel="Moving…" size="sm" variant="ghost" />
                  )}
                  <ActionButton
                    action={setCategoryActiveAction.bind(null, category.id, !category.isActive)}
                    label={category.isActive ? "Hide" : "Show"}
                    pendingLabel="Saving…"
                    size="sm"
                    variant="outline"
                  />
                </div>
              </div>
              <details className="text-sm">
                <summary className="cursor-pointer text-muted-foreground">Rename…</summary>
                <div className="mt-3">
                  <CategoryForm action={renameCategoryAction.bind(null, category.id)} defaultName={category.name} submitLabel="Rename" success="Renamed." />
                </div>
              </details>
            </li>
          ))}
        </ul>
        <div className="rounded-2xl bg-card p-5 ring-1 ring-foreground/10">
          <h3 className="mb-3 text-lg font-semibold">Add a category</h3>
          <CategoryForm action={addCategoryAction} submitLabel="Add category" success="Category added." />
        </div>
      </section>

      <section aria-labelledby="featured" className="flex flex-col gap-4">
        <div>
          <h2 id="featured" className="text-lg font-semibold">
            Featured events
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            The homepage shows the live, upcoming ones. Feature an event from its{" "}
            <Link href="/ocean/events?status=published" className="font-medium text-primary hover:underline">
              review page
            </Link>
            .
          </p>
        </div>
        {featured.length === 0 ? (
          <p className="rounded-2xl border border-dashed p-6 text-center text-sm text-muted-foreground">No events are featured.</p>
        ) : (
          <ul className="flex flex-col divide-y overflow-hidden rounded-2xl bg-card ring-1 ring-foreground/10">
            {featured.map((event) => (
              <li key={event.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                <span className="flex flex-col gap-0.5">
                  <Link href={`/ocean/events/${event.id}`} className="font-medium hover:underline">
                    {event.title}
                  </Link>
                  <span className="text-sm text-muted-foreground">{formatDate(event.startsAt, event.timezone)}</span>
                </span>
                <span className="flex items-center gap-3">
                  <EventStatusBadge status={event.status} endsAt={event.endsAt} />
                  <ActionButton action={setFeaturedAction.bind(null, event.id, false)} label="Unfeature" pendingLabel="Saving…" size="sm" variant="outline" />
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

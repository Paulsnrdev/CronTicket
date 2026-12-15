import { ArrowLeftIcon, PencilIcon, PlusIcon, TagIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";

import { EmptyState } from "@/components/shared/empty-state";
import { ActionButton } from "@/components/shared/action-button";
import { PageSkeleton } from "@/components/shared/skeletons";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db";
import { getOrganizerEvent } from "@/features/events/queries";
import { requireOrganizer } from "@/features/organizers/queries";
import { setPromoCodeActiveAction } from "@/features/promo-codes/actions";
import { listEventPromoCodes } from "@/features/promo-codes/queries";
import { listEventTiers } from "@/features/ticket-tiers/queries";
import { formatDate, formatTime } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Promo codes" };

export default function PromoCodesPage(props: PageProps<"/organizer/events/[eventId]/promo-codes">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <PromoCodes params={props.params} />
    </Suspense>
  );
}

type Code = Awaited<ReturnType<typeof listEventPromoCodes>>[number];

// Whether buyers can use it right now, and why not.
function codeState(code: Code, now: Date) {
  if (!code.isActive) return { label: "Off", dot: "bg-muted-foreground" };
  if (code.endsAt && now >= code.endsAt) return { label: "Ended", dot: "bg-muted-foreground" };
  if (code.maxUses !== null && code.usedCount >= code.maxUses) return { label: "Used up", dot: "bg-muted-foreground" };
  if (code.startsAt && now < code.startsAt) return { label: "Scheduled", dot: "bg-primary" };
  return { label: "Active", dot: "bg-success" };
}

async function PromoCodes({ params }: Pick<PageProps<"/organizer/events/[eventId]/promo-codes">, "params">) {
  const { organizer } = await requireOrganizer();
  const id = z.uuid().safeParse((await params).eventId);
  if (!id.success) notFound();
  const db = getDb();
  const [event, codes, tiers] = await Promise.all([
    getOrganizerEvent(db, organizer.id, id.data),
    listEventPromoCodes(db, organizer.id, id.data),
    listEventTiers(db, organizer.id, id.data),
  ]);
  if (!event) notFound();
  const open = event.status !== "cancelled" && event.status !== "suspended";
  const tierName = new Map(tiers.map((tier) => [tier.id, tier.name]));
  const when = (date: Date) => `${formatDate(date, event.timezone)}, ${formatTime(date, event.timezone)}`;
  const now = new Date();

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <Link href={`/organizer/events/${event.id}`} className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeftIcon className="size-4" aria-hidden />
        {event.title}
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold text-balance sm:text-3xl">Promo codes</h1>
        {open && (
          <Button asChild>
            <Link href={`/organizer/events/${event.id}/promo-codes/new`}>
              <PlusIcon aria-hidden />
              Add promo code
            </Link>
          </Button>
        )}
      </div>

      {codes.length === 0 ? (
        <EmptyState icon={TagIcon} title="No promo codes yet">
          Give fans, partners or groups a discount, e.g. 10% off with EARLYBIRD.
        </EmptyState>
      ) : (
        <ul className="flex flex-col divide-y rounded-xl border bg-card overflow-hidden">
          {codes.map((code) => {
            const state = codeState(code, now);
            return (
              <li key={code.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex min-w-0 flex-col gap-1 text-sm">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-base font-semibold">{code.code}</span>
                    <span className="inline-flex items-center gap-1.5 rounded-sm border bg-card px-2 py-0.5 text-xs font-medium whitespace-nowrap">
                      <span className={cn("size-1.5 rounded-full", state.dot)} aria-hidden />
                      {state.label}
                    </span>
                  </span>
                  <span>
                    {code.type === "percent" ? `${code.value}% off` : `${formatMoney(code.value)} off`}
                    {" · "}
                    {code.tierIds ? code.tierIds.map((tierId) => tierName.get(tierId) ?? "Deleted ticket type").join(", ") : "All ticket types"}
                    {code.minQuantity > 1 && ` · ${code.minQuantity}+ tickets`}
                  </span>
                  <span className="text-muted-foreground">
                    Used {code.usedCount.toLocaleString("en-NG")}
                    {code.maxUses !== null && ` of ${code.maxUses.toLocaleString("en-NG")}`} · {code.paidOrders.toLocaleString("en-NG")} paid{" "}
                    {code.paidOrders === 1 ? "order" : "orders"}, {formatMoney(code.discountMinor)} off in total
                  </span>
                  {(code.startsAt || code.endsAt) && (
                    <span className="text-muted-foreground">
                      {code.startsAt && `From ${when(code.startsAt)}`}
                      {code.startsAt && code.endsAt && " "}
                      {code.endsAt && `until ${when(code.endsAt)}`}
                    </span>
                  )}
                </div>
                {open && (
                  <div className="flex shrink-0 gap-2">
                    <Button asChild variant="outline" size="sm">
                      <Link href={`/organizer/events/${event.id}/promo-codes/${code.id}`}>
                        <PencilIcon aria-hidden />
                        Edit
                      </Link>
                    </Button>
                    <ActionButton
                      action={setPromoCodeActiveAction.bind(null, code.id, !code.isActive)}
                      label={code.isActive ? "Switch off" : "Switch on"}
                      pendingLabel="Saving…"
                      variant="outline"
                      size="sm"
                    />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {codes.length > 0 && (
        <p className="text-sm text-muted-foreground">
          Uses include checkouts in progress; an abandoned checkout gives its use back. Switching a code off doesn&apos;t change orders already placed.
        </p>
      )}
    </div>
  );
}

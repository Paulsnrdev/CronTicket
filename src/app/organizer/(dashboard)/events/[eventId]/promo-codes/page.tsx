import { PencilIcon, PlusIcon, TagIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";

import { ActionButton } from "@/components/shared/action-button";
import { PageSkeleton } from "@/components/shared/skeletons";
import { StatusPill } from "@/components/shared/status-pill";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db";
import { getOrganizerEvent } from "@/features/events/queries";
import { requireOrganizer } from "@/features/organizers/queries";
import { setPromoCodeActiveAction } from "@/features/promo-codes/actions";
import { listEventPromoCodes } from "@/features/promo-codes/queries";
import { listEventTiers } from "@/features/ticket-tiers/queries";
import { formatDate, formatTime } from "@/lib/dates";
import { formatMoney } from "@/lib/money";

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
  if (!code.isActive) return { label: "Off", tone: "muted" } as const;
  if (code.endsAt && now >= code.endsAt) return { label: "Ended", tone: "muted" } as const;
  if (code.maxUses !== null && code.usedCount >= code.maxUses) return { label: "Used up", tone: "muted" } as const;
  if (code.startsAt && now < code.startsAt) return { label: "Scheduled", tone: "primary" } as const;
  return { label: "Active", tone: "success" } as const;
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
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 className="text-xl font-bold">Promo codes</h2>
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
        <div className="flex flex-col items-center gap-1 rounded-2xl border border-dashed px-6 py-12 text-center">
          <TagIcon className="mb-2 size-8 text-muted-foreground" aria-hidden />
          <p className="font-medium">No promo codes yet</p>
          <p className="text-sm text-muted-foreground">Give fans, partners or groups a discount, e.g. 10% off with EARLYBIRD.</p>
        </div>
      ) : (
        <ul className="flex flex-col divide-y overflow-hidden rounded-2xl bg-card ring-1 ring-foreground/10">
          {codes.map((code) => {
            const state = codeState(code, now);
            return (
              <li key={code.id} className="flex flex-col gap-4 p-5 sm:flex-row sm:items-start sm:gap-6">
                <div className="flex min-w-0 flex-1 flex-col gap-2 text-sm">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="rounded-md bg-muted px-2 py-0.5 font-mono text-base font-semibold">{code.code}</span>
                    <StatusPill tone={state.tone}>{state.label}</StatusPill>
                  </div>
                  <p>
                    <span className="text-lg font-bold">{code.type === "percent" ? `${code.value}% off` : `${formatMoney(code.value)} off`}</span>
                    <span className="text-muted-foreground">
                      {" · "}
                      {code.tierIds ? code.tierIds.map((tierId) => tierName.get(tierId) ?? "Deleted ticket type").join(", ") : "All ticket types"}
                      {code.minQuantity > 1 && ` · ${code.minQuantity}+ tickets`}
                    </span>
                  </p>
                  <p>
                    Used {code.usedCount.toLocaleString("en-NG")}
                    {code.maxUses !== null && ` of ${code.maxUses.toLocaleString("en-NG")}`}
                    <span className="text-muted-foreground">
                      {" "}
                      · {code.paidOrders.toLocaleString("en-NG")} paid {code.paidOrders === 1 ? "order" : "orders"}, {formatMoney(code.discountMinor)} off in
                      total
                    </span>
                  </p>
                  {(code.startsAt || code.endsAt) && (
                    <p className="text-muted-foreground">
                      {code.startsAt && `From ${when(code.startsAt)}`}
                      {code.startsAt && code.endsAt && " "}
                      {code.endsAt && `${code.startsAt ? "until" : "Until"} ${when(code.endsAt)}`}
                    </p>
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

import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { PageSkeleton } from "@/components/shared/skeletons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { getDb } from "@/db";
import { listAuditLog } from "@/features/admin/audit";
import { AUDIT_AREAS, readAuditFilters } from "@/features/admin/schemas";
import { formatDate, formatTime } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { requireArea } from "@/server/session";

export const metadata: Metadata = { title: "Audit log" };

const TZ = "Africa/Lagos";

// Readable names for what's recorded. An action missing here shows as stored.
const ACTION: Record<string, string> = {
  "user.suspended": "Suspended an account",
  "user.reactivated": "Reactivated an account",
  "user.admin_granted": "Made an admin",
  "user.admin_removed": "Removed admin access",
  "organizer.registered": "Registered as an organizer",
  "organizer.verification_submitted": "Sent verification documents",
  "organizer.verified": "Verified an organizer",
  "organizer.verification_rejected": "Rejected an organizer's verification",
  "organizer.logo_submitted": "Sent a new logo for review",
  "organizer.logo_withdrawn": "Withdrew a logo from review",
  "organizer.logo_removed": "Removed their logo",
  "organizer.logo_approved": "Approved a logo",
  "organizer.logo_rejected": "Rejected a logo",
  "event.submitted": "Submitted an event for review",
  "event.withdrawn": "Withdrew an event from review",
  "event.approved": "Approved an event",
  "event.rejected": "Rejected an event",
  "event.suspended": "Suspended an event",
  "event.reinstated": "Reinstated an event",
  "event.featured": "Featured an event",
  "event.unfeatured": "Unfeatured an event",
  "event.banner_changed": "Changed a draft event's banner",
  "event.banner_submitted": "Sent a new event banner for review",
  "event.banner_withdrawn": "Withdrew an event banner from review",
  "event.banner_removed": "Removed an event banner",
  "event.banner_approved": "Approved an event banner",
  "event.banner_rejected": "Rejected an event banner",
  "event_staff.invited": "Invited door staff",
  "event_staff.joined": "Joined as door staff",
  "event_staff.removed": "Removed door staff",
  "event_staff.invite_revoked": "Revoked a door staff invite",
  "tickets.complimentary_issued": "Issued complimentary tickets",
  "payout_account.added": "Added a payout account",
  "payout_account.removed": "Removed a payout account",
  "payout.requested": "Requested a payout",
  "payout.cancelled": "Cancelled a payout",
  "payout.approved": "Approved a payout",
  "payout.rejected": "Rejected a payout",
  "payout.sent": "Sent a payout",
  "payout.send_failed": "Payout send not confirmed",
  "payout.paid": "Payout paid",
  "payout.failed": "Payout failed",
  "order.refunded": "Refunded an order",
  "refund.marked_failed": "Marked a refund as failed",
  "refund_request.declined": "Declined a refund request",
  "payment.rechecked": "Checked a payment with Paystack",
  "settings.updated": "Changed commission or settlement",
  "category.added": "Added a category",
  "category.renamed": "Renamed a category",
  "category.hidden": "Hid a category",
  "category.shown": "Showed a category",
  "category.moved": "Reordered categories",
};

// Pages that exist for a target, by its type.
const TARGET_LINK: Record<string, (id: string) => string> = {
  user: (id) => `/ocean/users/${id}`,
  event: (id) => `/ocean/events/${id}`,
};

// Metadata as short "key: value" pairs; amounts in kobo are shown as money.
function describe(metadata: Record<string, unknown>): string[] {
  return Object.entries(metadata).map(([key, value]) => {
    if (typeof value === "number" && key.endsWith("Minor")) return `${key.replace(/Minor$/, "")}: ${formatMoney(value)}`;
    if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return `${key}: ${value}`;
    return `${key}: ${JSON.stringify(value)}`;
  });
}

export default function AuditLogPage(props: PageProps<"/ocean/audit">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <AuditLog searchParams={props.searchParams} />
    </Suspense>
  );
}

async function AuditLog({ searchParams }: Pick<PageProps<"/ocean/audit">, "searchParams">) {
  await requireArea("admin");
  const filters = readAuditFilters(await searchParams);
  const { entries, more } = await listAuditLog(getDb(), filters);
  const link = (changes: Partial<typeof filters>) => {
    const next = { ...filters, page: 1, ...changes };
    const params = new URLSearchParams();
    if (next.area !== "all") params.set("area", next.area);
    if (next.actor) params.set("actor", next.actor);
    if (next.target) params.set("target", next.target);
    if (next.page > 1) params.set("page", String(next.page));
    const query = params.toString();
    return query ? `/ocean/audit?${query}` : "/ocean/audit";
  };

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-3xl font-bold">Audit log</h1>
        <p className="mt-1 text-sm text-muted-foreground">Every admin action and money movement, newest first. Entries can&apos;t be edited or deleted.</p>
      </div>

      <form method="get" className="flex flex-wrap items-end gap-3 rounded-2xl bg-card p-4 ring-1 ring-foreground/10 sm:p-5" role="search">
        {filters.target && <input type="hidden" name="target" value={filters.target} />}
        <label className="flex flex-col gap-1 text-sm font-medium">
          Area
          <NativeSelect name="area" defaultValue={filters.area}>
            {Object.entries(AUDIT_AREAS).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </NativeSelect>
        </label>
        <label className="flex min-w-56 flex-1 flex-col gap-1 text-sm font-medium">
          Done by (name or email)
          <Input name="actor" defaultValue={filters.actor} type="search" />
        </label>
        <Button type="submit">Filter</Button>
      </form>

      {filters.target && (
        <p className="text-sm">
          Showing one record&apos;s history.{" "}
          <Link href={link({ target: "" })} className="font-medium text-primary hover:underline">
            Show everything
          </Link>
        </p>
      )}

      {entries.length === 0 ? (
        <p className="rounded-2xl border border-dashed p-6 text-center text-sm text-muted-foreground">Nothing recorded matches.</p>
      ) : (
        <ul className="flex flex-col divide-y overflow-hidden rounded-2xl bg-card ring-1 ring-foreground/10">
          {entries.map((entry) => {
            const targetLink = TARGET_LINK[entry.targetType]?.(entry.targetId);
            return (
              <li key={entry.id} className="flex flex-col gap-1 p-4 text-sm">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <span className="font-medium">{ACTION[entry.action] ?? entry.action}</span>
                  <span className="text-xs text-muted-foreground">
                    {formatDate(entry.createdAt, TZ)}, {formatTime(entry.createdAt, TZ)}
                  </span>
                </div>
                <span className="text-muted-foreground">
                  {entry.actor ? `${entry.actor.name} (${entry.actor.email})` : "CronTicket, automatically"}
                </span>
                <span className="text-xs text-muted-foreground">
                  {entry.targetType.replace("_", " ")}{" "}
                  {targetLink ? (
                    <Link href={targetLink} className="font-mono hover:underline">
                      {entry.targetId.slice(0, 8)}
                    </Link>
                  ) : (
                    <span className="font-mono">{entry.targetId.slice(0, 8)}</span>
                  )}
                  {!filters.target && (
                    <>
                      {" · "}
                      <Link href={link({ target: entry.targetId })} className="hover:underline">
                        history
                      </Link>
                    </>
                  )}
                </span>
                {Object.keys(entry.metadata).length > 0 && (
                  <ul className="mt-1 flex flex-col gap-0.5 break-words text-xs text-muted-foreground">
                    {describe(entry.metadata).map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {(filters.page > 1 || more) && (
        <nav aria-label="Pages" className="flex justify-between">
          {filters.page > 1 ? (
            <Button asChild variant="outline" size="sm">
              <Link href={link({ page: filters.page - 1 })}>Previous</Link>
            </Button>
          ) : (
            <span />
          )}
          {more && (
            <Button asChild variant="outline" size="sm">
              <Link href={link({ page: filters.page + 1 })}>Next</Link>
            </Button>
          )}
        </nav>
      )}
    </div>
  );
}

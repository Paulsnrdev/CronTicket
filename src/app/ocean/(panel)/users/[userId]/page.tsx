import { ArrowLeftIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";

import { ActionButton } from "@/components/shared/action-button";
import { PageSkeleton } from "@/components/shared/skeletons";
import { StatusPill } from "@/components/shared/status-pill";
import { getDb } from "@/db";
import { reactivateUserAction, setAdminAction } from "@/features/admin/actions";
import { SuspendForm } from "@/features/admin/components/suspend-form";
import { getUserDetail } from "@/features/admin/users";
import { formatDate, formatTime } from "@/lib/dates";
import { requireArea } from "@/server/session";

export const metadata: Metadata = { title: "User" };

const TZ = "Africa/Lagos";
const ROLE = { attendee: "Attendee", organizer: "Organizer", admin: "Admin" } as const;
const VERIFICATION = { unverified: "Not verified", pending: "Verification pending", verified: "Verified", rejected: "Verification rejected" } as const;
const ACTION: Record<string, string> = {
  "user.suspended": "Suspended",
  "user.reactivated": "Reactivated",
  "user.admin_granted": "Made admin",
  "user.admin_removed": "Admin removed",
};

export default function UserPage(props: PageProps<"/ocean/users/[userId]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <User params={props.params} />
    </Suspense>
  );
}

async function User({ params }: Pick<PageProps<"/ocean/users/[userId]">, "params">) {
  const me = await requireArea("admin");
  const id = z.uuid().safeParse((await params).userId);
  if (!id.success) notFound();
  const detail = await getUserDetail(getDb(), id.data);
  if (!detail) notFound();
  const { user, profile, counts, history } = detail;
  const self = user.id === me.id;
  const when = (date: Date) => `${formatDate(date, TZ)}, ${formatTime(date, TZ)}`;

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <Link href="/ocean/users" className="flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeftIcon className="size-4" aria-hidden />
        Users
      </Link>
      <div>
        <h1 className="text-3xl font-bold break-words">{user.name}</h1>
        <p className="mt-1 text-sm break-all text-muted-foreground">{user.email}</p>
        {user.banned && (
          <p className="mt-2 flex flex-wrap items-center gap-2 text-sm">
            <StatusPill tone="destructive">Suspended</StatusPill>
            {user.banReason}
          </p>
        )}
      </div>

      <dl className="grid gap-x-6 gap-y-3 rounded-2xl bg-card p-5 text-sm ring-1 ring-foreground/10 sm:grid-cols-[auto_1fr] sm:p-6">
        <dt className="text-muted-foreground">Role</dt>
        <dd>{ROLE[user.role]}</dd>
        <dt className="text-muted-foreground">Email</dt>
        <dd>{user.emailVerified ? "Verified" : "Not verified"}</dd>
        <dt className="text-muted-foreground">Phone</dt>
        <dd>{user.phone || "None"}</dd>
        <dt className="text-muted-foreground">Joined</dt>
        <dd>{when(user.createdAt)}</dd>
        {profile && (
          <>
            <dt className="text-muted-foreground">Organizer</dt>
            <dd>
              <Link href={`/organizers/${profile.slug}`} className="underline-offset-4 hover:underline">
                {profile.displayName}
              </Link>{" "}
              · {VERIFICATION[profile.verificationStatus]} · {counts.events} events
            </dd>
          </>
        )}
        <dt className="text-muted-foreground">Activity</dt>
        <dd>
          {counts.orders} orders · {counts.tickets} tickets held · signed in on {counts.sessions} {counts.sessions === 1 ? "device" : "devices"}
        </dd>
      </dl>

      {self ? (
        <p className="text-sm text-muted-foreground">This is your account. Another admin can change its role or suspend it.</p>
      ) : (
        <>
          {user.role !== "organizer" && !user.banned && (
            <section className="flex flex-col gap-3 rounded-2xl bg-card p-5 ring-1 ring-foreground/10 sm:p-6">
              <h2 className="text-lg font-semibold">Admin access</h2>
              <p className="text-sm text-muted-foreground">
                {user.role === "admin"
                  ? "They can run the whole platform from here, including approving payouts."
                  : "Admins can run the whole platform, including approving payouts. Only grant it to staff."}
              </p>
              <ActionButton
                action={setAdminAction.bind(null, user.id, user.role !== "admin")}
                label={user.role === "admin" ? "Remove admin" : "Make admin"}
                pendingLabel="Saving…"
                confirm={user.role === "admin" ? `Remove admin from ${user.name}?` : `Make ${user.name} an admin? They're signed out and get full access at their next sign-in.`}
                variant="outline"
              />
            </section>
          )}

          <section className="flex flex-col gap-3 rounded-2xl bg-card p-5 ring-1 ring-foreground/10 sm:p-6">
            <h2 className="text-lg font-semibold">{user.banned ? "Reactivate" : "Suspend"}</h2>
            {user.banned ? (
              <ActionButton
                action={reactivateUserAction.bind(null, user.id)}
                label="Reactivate account"
                pendingLabel="Reactivating…"
                confirm={`Reactivate ${user.name}? They can sign in again.`}
                variant="outline"
              />
            ) : user.role === "admin" ? (
              <p className="text-sm text-muted-foreground">Remove their admin access before suspending them.</p>
            ) : (
              <SuspendForm userId={user.id} name={user.name} />
            )}
          </section>
        </>
      )}

      {history.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">History</h2>
          <ul className="flex flex-col divide-y overflow-hidden rounded-2xl bg-card ring-1 ring-foreground/10 text-sm">
            {history.map((entry, index) => (
              <li key={index} className="flex flex-wrap justify-between gap-2 p-3">
                <span>
                  {ACTION[entry.action] ?? entry.action}
                  {typeof entry.metadata.reason === "string" && <span className="text-muted-foreground">: {entry.metadata.reason}</span>}
                </span>
                <span className="text-muted-foreground">
                  {entry.actorName ?? "Someone"} · {when(entry.createdAt)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

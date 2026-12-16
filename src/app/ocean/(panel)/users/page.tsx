import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { PageSkeleton } from "@/components/shared/skeletons";
import { StatusPill } from "@/components/shared/status-pill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { getDb } from "@/db";
import { readUserFilters } from "@/features/admin/schemas";
import { searchUsers } from "@/features/admin/users";
import { formatDate } from "@/lib/dates";
import { requireArea } from "@/server/session";

export const metadata: Metadata = { title: "Users" };

const ROLE = { attendee: "Attendee", organizer: "Organizer", admin: "Admin" } as const;

export default function UsersPage(props: PageProps<"/ocean/users">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Users searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Users({ searchParams }: Pick<PageProps<"/ocean/users">, "searchParams">) {
  await requireArea("admin");
  const filters = readUserFilters(await searchParams);
  const { users, more } = await searchUsers(getDb(), filters);
  const pageLink = (page: number) => {
    const params = new URLSearchParams();
    if (filters.q) params.set("q", filters.q);
    if (filters.role) params.set("role", filters.role);
    if (filters.suspended) params.set("suspended", "1");
    if (page > 1) params.set("page", String(page));
    const query = params.toString();
    return query ? `/ocean/users?${query}` : "/ocean/users";
  };

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-3xl font-bold">Users</h1>

      <form method="get" className="flex flex-wrap items-end gap-3 rounded-2xl bg-card p-4 ring-1 ring-foreground/10 sm:p-5" role="search">
        <label className="flex min-w-56 flex-1 flex-col gap-1 text-sm font-medium">
          Name or email
          <Input name="q" defaultValue={filters.q} type="search" />
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">
          Role
          <NativeSelect name="role" defaultValue={filters.role ?? ""}>
            <option value="">Any</option>
            <option value="attendee">Attendees</option>
            <option value="organizer">Organizers</option>
            <option value="admin">Admins</option>
          </NativeSelect>
        </label>
        <label className="flex h-9 items-center gap-2 text-sm font-medium">
          <input type="checkbox" name="suspended" value="1" defaultChecked={filters.suspended} className="size-4" />
          Suspended only
        </label>
        <Button type="submit">Search</Button>
      </form>

      {users.length === 0 ? (
        <p className="rounded-2xl border border-dashed p-6 text-center text-sm text-muted-foreground">No users match.</p>
      ) : (
        <div className="overflow-x-auto rounded-2xl bg-card ring-1 ring-foreground/10">
          <table className="w-full text-left text-sm">
            <thead className="bg-muted">
              <tr>
                <th scope="col" className="px-4 py-3 font-medium">Name</th>
                <th scope="col" className="px-4 py-3 font-medium">Email</th>
                <th scope="col" className="px-4 py-3 font-medium">Role</th>
                <th scope="col" className="px-4 py-3 font-medium">Joined</th>
              </tr>
            </thead>
            <tbody>
              {users.map((user) => (
                <tr key={user.id} className="border-t">
                  <td className="px-4 py-3">
                    <Link href={`/ocean/users/${user.id}`} className="font-medium underline-offset-4 hover:underline">
                      {user.name}
                    </Link>
                    {user.banned && (
                      <span className="ml-2">
                        <StatusPill tone="destructive">Suspended</StatusPill>
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 break-all">
                    {user.email}
                    {!user.emailVerified && <span className="ml-2 text-xs text-muted-foreground">unverified</span>}
                  </td>
                  <td className="px-4 py-3">{ROLE[user.role]}</td>
                  <td className="px-4 py-3 whitespace-nowrap text-muted-foreground">{formatDate(user.createdAt, "Africa/Lagos")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {(filters.page > 1 || more) && (
        <nav aria-label="Pages" className="flex justify-between">
          {filters.page > 1 ? (
            <Button asChild variant="outline" size="sm">
              <Link href={pageLink(filters.page - 1)}>Previous</Link>
            </Button>
          ) : (
            <span />
          )}
          {more && (
            <Button asChild variant="outline" size="sm">
              <Link href={pageLink(filters.page + 1)}>Next</Link>
            </Button>
          )}
        </nav>
      )}
    </div>
  );
}

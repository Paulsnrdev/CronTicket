import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { EmptyState } from "@/components/shared/empty-state";
import { PageSkeleton } from "@/components/shared/skeletons";
import { StatusBadge } from "@/components/shared/status-badge";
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
      <h1 className="text-2xl font-semibold text-balance sm:text-3xl">Users</h1>

      <form method="get" className="flex flex-wrap items-end gap-3" role="search">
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
        <label className="flex h-10 items-center gap-2 text-sm font-medium">
          <input type="checkbox" name="suspended" value="1" defaultChecked={filters.suspended} className="size-4 accent-primary" />
          Suspended only
        </label>
        <Button type="submit">Search</Button>
      </form>

      {users.length === 0 ? (
        <EmptyState title="No users match." className="py-10" />
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full text-left text-sm">
            <thead className="border-b bg-muted/50 text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="px-4 py-2 font-medium">Name</th>
                <th scope="col" className="px-4 py-2 font-medium">Email</th>
                <th scope="col" className="px-4 py-2 font-medium">Role</th>
                <th scope="col" className="px-4 py-2 font-medium">Joined</th>
              </tr>
            </thead>
            <tbody>
              {users.map((user) => (
                <tr key={user.id} className="border-t hover:bg-muted/40">
                  <td className="px-4 py-2">
                    <Link href={`/ocean/users/${user.id}`} className="font-medium underline-offset-4 hover:underline">
                      {user.name}
                    </Link>
                    {user.banned && (
                      <StatusBadge tone="destructive" className="ml-2">
                        Suspended
                      </StatusBadge>
                    )}
                  </td>
                  <td className="px-4 py-2 break-all">
                    {user.email}
                    {!user.emailVerified && <span className="ml-2 text-xs text-muted-foreground">unverified</span>}
                  </td>
                  <td className="px-4 py-2">{ROLE[user.role]}</td>
                  <td className="px-4 py-2 whitespace-nowrap text-muted-foreground">{formatDate(user.createdAt, "Africa/Lagos")}</td>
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

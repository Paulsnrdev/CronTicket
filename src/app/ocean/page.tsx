import type { Metadata } from "next";
import { Suspense } from "react";

import { PageSkeleton } from "@/components/shared/skeletons";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getPlatformCounts } from "@/features/admin/queries";
import { requireArea } from "@/server/session";

export const metadata: Metadata = { title: "Admin" };

const numberFormat = new Intl.NumberFormat("en-NG");

async function AdminOverview() {
  await requireArea("admin");
  const counts = await getPlatformCounts();

  const stats = [
    { label: "Registered users", value: counts.userCount },
    { label: "Organizers", value: counts.organizerCount },
    { label: "Events", value: counts.eventCount },
    { label: "Published events", value: counts.publishedCount },
  ];

  return (
    <div className="flex flex-col gap-8">
      <h1 className="text-3xl font-bold">Platform overview</h1>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((stat) => (
          <li key={stat.label}>
            <Card>
              <CardHeader>
                <CardDescription>{stat.label}</CardDescription>
                <CardTitle className="text-3xl tabular-nums">{numberFormat.format(stat.value)}</CardTitle>
              </CardHeader>
            </Card>
          </li>
        ))}
      </ul>
    </div>
  );
}

// Reads the session behind its own boundary, so moving between pages in this area doesn't block.
export default function AdminOverviewPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <AdminOverview />
    </Suspense>
  );
}

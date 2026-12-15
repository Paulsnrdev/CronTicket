import type { Metadata } from "next";
import { Suspense } from "react";

import { AreaGate } from "@/components/shared/area-gate";
import { DashboardShell } from "@/components/shared/dashboard-shell";
import { SiteHeader } from "@/components/shared/site-header";
import { PageSkeleton } from "@/components/shared/skeletons";

import { AdminNav } from "./admin-nav";

// The admin area lives at /ocean rather than /admin so bots probing common admin paths hit a 404.
// The URL is not the protection: AreaGate checks the admin role on every request.
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function AdminLayout({ children }: LayoutProps<"/ocean">) {
  return (
    <div className="flex flex-1 flex-col">
      <SiteHeader />
      <Suspense
        fallback={
          <div className="page-container py-10">
            <PageSkeleton />
          </div>
        }
      >
        <AreaGate area="admin">
          <DashboardShell sidebar={<AdminNav />}>{children}</DashboardShell>
        </AreaGate>
      </Suspense>
    </div>
  );
}

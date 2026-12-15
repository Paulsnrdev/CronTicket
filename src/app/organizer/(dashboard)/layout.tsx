import { Suspense, type ReactNode } from "react";

import { AreaGate } from "@/components/shared/area-gate";
import { DashboardShell } from "@/components/shared/dashboard-shell";
import { PageSkeleton } from "@/components/shared/skeletons";

import { OrganizerNav } from "./organizer-nav";

export default function OrganizerDashboardLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="page-container py-10">
          <PageSkeleton />
        </div>
      }
    >
      <AreaGate area="organizer">
        <DashboardShell sidebar={<OrganizerNav />}>{children}</DashboardShell>
      </AreaGate>
    </Suspense>
  );
}

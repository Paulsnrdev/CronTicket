import { Suspense, type ReactNode } from "react";

import { AreaGate } from "@/components/shared/area-gate";
import { PageSkeleton } from "@/components/shared/skeletons";

import { OrganizerNav } from "./organizer-nav";

export default function OrganizerDashboardLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <AreaGate area="organizer">
        <div className="grid gap-8 lg:grid-cols-[12rem_minmax(0,1fr)] lg:gap-10">
          <OrganizerNav />
          <div className="min-w-0">{children}</div>
        </div>
      </AreaGate>
    </Suspense>
  );
}

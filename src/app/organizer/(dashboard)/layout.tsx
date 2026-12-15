import { Suspense, type ReactNode } from "react";

import { AreaGate } from "@/components/shared/area-gate";
import { PageSkeleton } from "@/components/shared/skeletons";

import { OrganizerNav } from "./organizer-nav";

export default function OrganizerDashboardLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <AreaGate area="organizer">
        <OrganizerNav />
        {children}
      </AreaGate>
    </Suspense>
  );
}

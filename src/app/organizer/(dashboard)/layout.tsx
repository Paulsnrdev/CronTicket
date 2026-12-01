import { Suspense, type ReactNode } from "react";

import { AreaGate } from "@/components/shared/area-gate";
import { PageSkeleton } from "@/components/shared/skeletons";

export default function OrganizerDashboardLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <AreaGate area="organizer">{children}</AreaGate>
    </Suspense>
  );
}

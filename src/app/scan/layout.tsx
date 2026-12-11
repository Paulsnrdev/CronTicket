import { Suspense } from "react";

import { AreaGate } from "@/components/shared/area-gate";
import { PageSkeleton } from "@/components/shared/skeletons";

// Any signed-in user may open /scan; each event's page then checks they may scan that event.
export default function ScanLayout({ children }: LayoutProps<"/scan">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <AreaGate area="account">{children}</AreaGate>
    </Suspense>
  );
}

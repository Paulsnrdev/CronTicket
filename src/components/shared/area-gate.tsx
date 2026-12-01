import type { ReactNode } from "react";

import type { Area } from "@/server/access";
import { requireArea } from "@/server/session";

// Renders children only for users allowed into `area`; others are redirected or shown a 404.
// Place inside <Suspense>: it reads the session.
export async function AreaGate({ area, children }: { area: Area; children: ReactNode }) {
  await requireArea(area);
  return children;
}

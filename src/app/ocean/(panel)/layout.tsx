import type { Metadata } from "next";
import { Suspense } from "react";

import { AreaGate } from "@/components/shared/area-gate";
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
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-10 sm:px-6">
        <Suspense fallback={<PageSkeleton />}>
          <AreaGate area="admin">
            <div className="grid gap-8 lg:grid-cols-[12rem_minmax(0,1fr)] lg:gap-10">
              <AdminNav />
              <div className="min-w-0">{children}</div>
            </div>
          </AreaGate>
        </Suspense>
      </main>
    </div>
  );
}

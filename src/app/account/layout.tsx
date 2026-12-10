import { Suspense } from "react";

import { AreaGate } from "@/components/shared/area-gate";
import { SiteHeader } from "@/components/shared/site-header";
import { PageSkeleton } from "@/components/shared/skeletons";

import { AccountNav } from "./account-nav";

export default function AccountLayout({ children }: LayoutProps<"/account">) {
  return (
    <div className="flex flex-1 flex-col">
      <SiteHeader />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-10 sm:px-6">
        <Suspense fallback={<PageSkeleton />}>
          <AreaGate area="account">
            <AccountNav />
            {children}
          </AreaGate>
        </Suspense>
      </main>
    </div>
  );
}

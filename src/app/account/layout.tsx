import { Suspense } from "react";

import { AreaGate } from "@/components/shared/area-gate";
import { SiteHeader } from "@/components/shared/site-header";
import { PageSkeleton } from "@/components/shared/skeletons";
import { getDb } from "@/db";
import { getUnreadCount } from "@/features/notifications/unread";
import { isOnDoorTeam } from "@/features/scanner/queries";
import { requireArea } from "@/server/session";

import { AccountNav } from "./account-nav";

// Inside the gate, so the count is only looked up for a signed-in user.
async function Nav() {
  const user = await requireArea("account");
  // Organizers can always scan their own events; anyone else only once they're on a door team.
  const [unread, canScan] = await Promise.all([getUnreadCount(user.id), user.role === "organizer" || isOnDoorTeam(getDb(), user.id)]);
  return <AccountNav unread={unread} canScan={canScan} />;
}

export default function AccountLayout({ children }: LayoutProps<"/account">) {
  return (
    <div className="flex flex-1 flex-col">
      <SiteHeader />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-10 sm:px-6">
        <Suspense fallback={<PageSkeleton />}>
          <AreaGate area="account">
            <Nav />
            {children}
          </AreaGate>
        </Suspense>
      </main>
    </div>
  );
}

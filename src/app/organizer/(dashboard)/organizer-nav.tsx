import { BadgeCheckIcon, CalendarDaysIcon, CalendarPlusIcon, LandmarkIcon, LayoutDashboardIcon, ScanLineIcon, StoreIcon, WalletIcon } from "lucide-react";
import Link from "next/link";

import { SectionNav } from "@/components/shared/section-nav";
import { Button } from "@/components/ui/button";
import { OrganizerAvatar } from "@/features/discovery/components/organizer-avatar";
import { requireOrganizer } from "@/features/organizers/queries";

// The organizer studio's sidebar: an obsidian panel with the organizer's name, the main action and
// the sections of the dashboard. On phones it collapses to an obsidian tab strip under the header.
export async function OrganizerNav() {
  const { organizer } = await requireOrganizer();

  return (
    <div className="dark -mx-4 flex flex-col gap-6 px-4 sm:-mx-6 sm:px-6 lg:mx-0 lg:rounded-xl lg:p-4">
      <div className="hidden items-center gap-3 lg:flex">
        <OrganizerAvatar name={organizer.displayName} logoUrl={organizer.logoUrl} />
        <div className="flex min-w-0 flex-col">
          <span className="eyebrow text-muted-foreground">Organizer studio</span>
          <span className="flex items-center gap-1 truncate font-semibold">
            <span className="truncate">{organizer.displayName}</span>
            {organizer.verificationStatus === "verified" && <BadgeCheckIcon className="size-4 shrink-0 text-primary" aria-label="Verified" />}
          </span>
        </div>
      </div>
      <Button asChild className="hidden lg:inline-flex">
        <Link href="/organizer/events/new">
          <CalendarPlusIcon aria-hidden />
          New event
        </Link>
      </Button>
      <SectionNav
        label="Organizer"
        groups={[
          {
            title: "Studio",
            links: [
              { href: "/organizer", label: "Overview", icon: <LayoutDashboardIcon aria-hidden /> },
              { href: "/organizer/events", label: "Events", icon: <CalendarDaysIcon aria-hidden /> },
            ],
          },
          {
            title: "Money",
            links: [
              { href: "/organizer/wallet", label: "Wallet", icon: <WalletIcon aria-hidden /> },
              { href: "/organizer/wallet/accounts", label: "Payout accounts", icon: <LandmarkIcon aria-hidden /> },
            ],
          },
          {
            title: "Settings",
            links: [
              { href: "/organizer/profile", label: "Profile", icon: <StoreIcon aria-hidden /> },
              { href: "/scan", label: "Scan tickets", icon: <ScanLineIcon aria-hidden /> },
            ],
          },
        ]}
      />
    </div>
  );
}

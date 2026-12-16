"use client";

import { CalendarDaysIcon, CalendarPlusIcon, LayoutDashboardIcon, UserRoundIcon, WalletIcon } from "lucide-react";
import Link from "next/link";

import { SideNav } from "@/components/shared/side-nav";
import { Button } from "@/components/ui/button";

export function OrganizerNav() {
  return (
    <SideNav
      label="Organizer"
      groups={[
        {
          links: [
            { href: "/organizer", label: "Overview", icon: LayoutDashboardIcon },
            { href: "/organizer/events", label: "Events", icon: CalendarDaysIcon },
            { href: "/organizer/wallet", label: "Wallet", icon: WalletIcon },
            { href: "/organizer/profile", label: "Profile", icon: UserRoundIcon },
          ],
        },
      ]}
      footer={
        <Button asChild className="mt-4 hidden w-full lg:flex">
          <Link href="/organizer/events/new">
            <CalendarPlusIcon aria-hidden />
            New event
          </Link>
        </Button>
      }
    />
  );
}

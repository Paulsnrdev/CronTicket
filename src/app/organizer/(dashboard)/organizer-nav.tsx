"use client";

import { CalendarDaysIcon, CalendarPlusIcon, LayoutDashboardIcon, UserRoundIcon, WalletIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const LINKS = [
  { href: "/organizer", label: "Overview", icon: LayoutDashboardIcon },
  { href: "/organizer/events", label: "Events", icon: CalendarDaysIcon },
  { href: "/organizer/wallet", label: "Wallet", icon: WalletIcon },
  { href: "/organizer/profile", label: "Profile", icon: UserRoundIcon },
];

// A sidebar on desktop; a scrolling row of tabs on phones. Overview is only active on its own
// page; the others stay active on everything beneath them.
export function OrganizerNav() {
  const pathname = usePathname();

  return (
    <nav aria-label="Organizer" className="lg:sticky lg:top-22 lg:self-start">
      <ul className="-mx-4 flex gap-1 overflow-x-auto border-b px-4 pb-px lg:mx-0 lg:flex-col lg:border-b-0 lg:px-0">
        {LINKS.map(({ href, label, icon: Icon }) => {
          const active = href === "/organizer" ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "-mb-px flex items-center gap-2.5 border-b-2 px-3 py-3 text-sm font-medium whitespace-nowrap lg:mb-0 lg:rounded-lg lg:border-b-0 lg:py-2.5",
                  active
                    ? "border-primary text-foreground lg:bg-card lg:shadow-sm lg:ring-1 lg:ring-foreground/10"
                    : "border-transparent text-muted-foreground hover:text-foreground lg:hover:bg-card/60",
                )}
              >
                <Icon className={cn("hidden size-4 lg:block", active && "text-primary")} aria-hidden />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
      <Button asChild className="mt-4 hidden w-full lg:flex">
        <Link href="/organizer/events/new">
          <CalendarPlusIcon aria-hidden />
          New event
        </Link>
      </Button>
    </nav>
  );
}

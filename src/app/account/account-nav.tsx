"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { UnreadCount } from "@/features/notifications/components/unread-count";
import { cn } from "@/lib/utils";

const LINKS = [
  { href: "/account", label: "Overview" },
  { href: "/account/tickets", label: "Tickets" },
  { href: "/account/orders", label: "Orders" },
  { href: "/account/notifications", label: "Notifications" },
  { href: "/account/settings", label: "Settings" },
];

export function AccountNav({ unread }: { unread: number }) {
  const pathname = usePathname();
  return (
    <nav aria-label="My account" className="-mx-4 mb-8 overflow-x-auto border-b px-4 sm:mx-0 sm:px-0">
      <ul className="flex gap-6">
        {LINKS.map(({ href, label }) => {
          const active = href === "/account" ? pathname === href : pathname.startsWith(href);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "-mb-px inline-block border-b-2 py-3 text-sm font-medium whitespace-nowrap",
                  active ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                {label}
                {href === "/account/notifications" && unread > 0 && <UnreadCount count={unread} />}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

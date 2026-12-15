"use client";

import {
  BellIcon,
  ChevronDownIcon,
  LayoutDashboardIcon,
  LogOutIcon,
  MoonIcon,
  ReceiptTextIcon,
  SettingsIcon,
  ShieldIcon,
  SunIcon,
  TicketIcon,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useTheme } from "next-themes";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useSignOut } from "@/features/auth/components/sign-out-button";
import type { Role } from "@/server/access";

export type HeaderUser = { name: string; email: string; role: Role; unread: number };

type MenuLink = { href: string; label: string; icon: LucideIcon };

// The signed-in links, shared by the account menu and the mobile menu so they never differ.
export function accountLinks(user: HeaderUser): MenuLink[] {
  return [
    { href: "/account/tickets", label: "My tickets", icon: TicketIcon },
    { href: "/account/orders", label: "Orders", icon: ReceiptTextIcon },
    { href: "/account/notifications", label: user.unread > 0 ? `Notifications (${user.unread})` : "Notifications", icon: BellIcon },
    { href: "/account/settings", label: "Settings", icon: SettingsIcon },
    ...(user.role === "organizer" ? [{ href: "/organizer", label: "Organizer dashboard", icon: LayoutDashboardIcon }] : []),
    ...(user.role === "admin" ? [{ href: "/ocean", label: "Admin", icon: ShieldIcon }] : []),
  ];
}

export function initials(name: string) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase())
    .join("");
}

const triggerClass =
  "inline-flex h-9 items-center gap-1 rounded-md px-3 text-sm font-medium text-foreground/80 outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/40 aria-expanded:bg-muted aria-expanded:text-foreground";

// A labelled dropdown of plain links (categories, cities).
export function LinksMenu({ label, links }: { label: string; links: { href: string; label: string }[] }) {
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger className={triggerClass}>
        {label}
        <ChevronDownIcon className="size-3.5 opacity-60" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="grid max-h-[70vh] w-72 grid-cols-1 overflow-y-auto">
        {links.map((link) => (
          <DropdownMenuItem key={link.href} asChild>
            <Link href={link.href}>{link.label}</Link>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function AccountMenu({ user }: { user: HeaderUser }) {
  const { pending, signOut } = useSignOut();
  const { resolvedTheme, setTheme } = useTheme();

  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger
        className="relative inline-flex size-10 items-center justify-center rounded-full bg-foreground text-sm font-semibold text-background outline-none hover:bg-foreground/85 focus-visible:ring-3 focus-visible:ring-ring/40"
        aria-label={user.unread > 0 ? `Account menu, ${user.unread} unread notifications` : "Account menu"}
      >
        {initials(user.name) || "Me"}
        {user.unread > 0 && (
          <span className="absolute -top-0.5 -right-0.5 size-3 rounded-full border-2 border-background bg-primary" aria-hidden />
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>
          <span className="block truncate font-semibold">{user.name}</span>
          <span className="block truncate text-xs text-muted-foreground">{user.email}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {accountLinks(user).map(({ href, label, icon: Icon }) => (
          <DropdownMenuItem key={href} asChild>
            <Link href={href}>
              <Icon aria-hidden />
              {label}
            </Link>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        {/* Icons swap through the `dark` class, so the first render matches the server. */}
        <DropdownMenuItem onSelect={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}>
          <MoonIcon className="[html.dark_&]:hidden" aria-hidden />
          <SunIcon className="hidden [html.dark_&]:block" aria-hidden />
          <span className="[html.dark_&]:hidden">Dark mode</span>
          <span className="hidden [html.dark_&]:inline">Light mode</span>
        </DropdownMenuItem>
        <DropdownMenuItem disabled={pending} onSelect={() => void signOut()}>
          <LogOutIcon aria-hidden />
          {pending ? "Signing out…" : "Sign out"}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

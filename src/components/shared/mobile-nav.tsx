"use client";

import {
  BellIcon,
  ChevronDownIcon,
  LayoutDashboardIcon,
  LogOutIcon,
  MenuIcon,
  ReceiptTextIcon,
  SearchIcon,
  SettingsIcon,
  ShieldIcon,
  TicketIcon,
  type LucideIcon,
} from "lucide-react";
import Form from "next/form";
import Link from "next/link";
import { useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetClose, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { useSignOut } from "@/features/auth/components/sign-out-button";
import { cn } from "@/lib/utils";
import type { Role } from "@/server/access";

import { ThemeToggle } from "./theme-toggle";

export type HeaderUser = { name: string; email: string; role: Role; unread: number };
type MenuLink = { href: string; label: string };

function accountLinks(user: HeaderUser): (MenuLink & { icon: LucideIcon; badge?: number })[] {
  return [
    { href: "/account/tickets", label: "My tickets", icon: TicketIcon },
    { href: "/account/orders", label: "Orders", icon: ReceiptTextIcon },
    { href: "/account/notifications", label: "Notifications", icon: BellIcon, badge: user.unread > 0 ? user.unread : undefined },
    { href: "/account/settings", label: "Settings", icon: SettingsIcon },
    ...(user.role === "organizer" ? [{ href: "/organizer", label: "Organizer dashboard", icon: LayoutDashboardIcon }] : []),
    ...(user.role === "admin" ? [{ href: "/ocean", label: "Admin", icon: ShieldIcon }] : []),
  ];
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase())
    .join("");
}

// Phones: everything the header offers on larger screens, plus discovery links, in a sheet from the right.
// Categories and cities stay collapsed so the menu reads calmly at a glance. Every link closes it (SheetClose); so does searching.
export function MobileNav({
  user,
  discover,
  categories,
  cities,
}: {
  user: HeaderUser | null;
  discover: MenuLink[];
  categories: MenuLink[];
  cities: MenuLink[];
}) {
  const [open, setOpen] = useState(false);
  const { pending, signOut } = useSignOut();

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon" className="size-10" aria-label="Open menu">
          <MenuIcon className="size-5" aria-hidden />
        </Button>
      </SheetTrigger>
      <SheetContent title="Menu">
        <div className="flex min-h-full flex-col">
          <div className="flex flex-col gap-6 px-4 py-5">
            <Form action="/events" role="search" onSubmit={() => setOpen(false)}>
              <label htmlFor="mobile-q" className="sr-only">
                Search events
              </label>
              <div className="relative">
                <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                <Input id="mobile-q" name="q" type="search" placeholder="Search events, artists, venues" className="h-10 pl-9" />
              </div>
            </Form>

            {user ? (
              <Section title="Your account">
                <div className="mb-1 flex items-center gap-3 px-2 py-1.5">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-foreground text-xs font-semibold text-background" aria-hidden>
                    {initials(user.name)}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold">{user.name}</span>
                    <span className="block truncate text-xs text-muted-foreground">{user.email}</span>
                  </span>
                </div>
                {accountLinks(user).map(({ href, label, icon: Icon, badge }) => (
                  <NavItem key={href} href={href}>
                    <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                    <span className="flex-1">{label}</span>
                    {badge !== undefined && (
                      <span className="rounded-full bg-primary px-2 py-0.5 text-xs font-semibold text-primary-foreground">
                        {badge}
                      </span>
                    )}
                  </NavItem>
                ))}
              </Section>
            ) : (
              <div className="grid grid-cols-2 gap-2.5">
                <Button asChild variant="outline" size="lg" className="h-11" onClick={() => setOpen(false)}>
                  <Link href="/login">Sign in</Link>
                </Button>
                <Button asChild size="lg" className="h-11 bg-foreground text-background hover:bg-foreground/85" onClick={() => setOpen(false)}>
                  <Link href="/register">Create account</Link>
                </Button>
              </div>
            )}

            <Section title="Discover">
              {discover.map((link) => (
                <NavItem key={link.href} href={link.href}>
                  {link.label}
                </NavItem>
              ))}
            </Section>

            <div className="flex flex-col gap-1 border-t pt-4">
              {categories.length > 0 && (
                <CollapsibleSection title="Categories" count={categories.length}>
                  {categories.map((link) => (
                    <PillItem key={link.href} href={link.href}>
                      {link.label}
                    </PillItem>
                  ))}
                </CollapsibleSection>
              )}
              {cities.length > 0 && (
                <CollapsibleSection title="Cities" count={cities.length}>
                  {cities.map((link) => (
                    <PillItem key={link.href} href={link.href}>
                      {link.label}
                    </PillItem>
                  ))}
                </CollapsibleSection>
              )}
            </div>

            <div className="border-t pt-3">
              <NavItem href={user?.role === "organizer" ? "/organizer" : "/organizer/onboarding"}>
                <span className="text-primary">
                  {user?.role === "organizer" ? "Organizer dashboard" : "Sell tickets on CronTicket"}
                </span>
              </NavItem>
            </div>
          </div>

          <div className="mt-auto flex flex-col gap-3 border-t px-5 py-4">
            <div className="flex items-center justify-between">
              <span className="text-sm text-muted-foreground">Appearance</span>
              <ThemeToggle />
            </div>
            {user && (
              <Button variant="outline" size="lg" className="h-11 w-full" disabled={pending} onClick={() => void signOut()}>
                <LogOutIcon aria-hidden />
                {pending ? "Signing out…" : "Sign out"}
              </Button>
            )}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-0.5">
      <h2 className="mb-1 px-2 text-xs font-medium tracking-[0.14em] text-muted-foreground uppercase">{title}</h2>
      {children}
    </section>
  );
}

function CollapsibleSection({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <section className="flex flex-col">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        className="flex min-h-11 items-center justify-between gap-2 rounded-lg px-2 text-left text-[0.9375rem] font-medium transition-colors hover:bg-muted"
      >
        <span className="flex items-center gap-2">
          {title}
          <span className="text-xs font-normal text-muted-foreground">{count}</span>
        </span>
        <ChevronDownIcon
          className={cn("size-4 text-muted-foreground transition-transform duration-200", expanded && "rotate-180")}
          aria-hidden
        />
      </button>
      {expanded && <div className="mt-1.5 mb-2 flex flex-wrap gap-2 px-2">{children}</div>}
    </section>
  );
}

function NavItem({ href, children }: { href: string; children: ReactNode }) {
  return (
    <SheetClose asChild>
      <Link
        href={href}
        className="flex min-h-10 items-center gap-3 rounded-lg px-2 text-[0.9375rem] font-medium transition-colors hover:bg-muted hover:text-primary"
      >
        {children}
      </Link>
    </SheetClose>
  );
}

function PillItem({ href, children }: { href: string; children: ReactNode }) {
  return (
    <SheetClose asChild>
      <Link
        href={href}
        className="inline-flex h-8 items-center rounded-full border bg-card px-3 text-xs font-medium transition-colors hover:border-primary hover:text-primary"
      >
        {children}
      </Link>
    </SheetClose>
  );
}

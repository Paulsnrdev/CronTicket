"use client";

import { LogOutIcon, MenuIcon, SearchIcon } from "lucide-react";
import Form from "next/form";
import Link from "next/link";
import { useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetClose, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { useSignOut } from "@/features/auth/components/sign-out-button";

import { accountLinks, initials, type HeaderUser } from "./header-menus";
import { ThemeToggle } from "./theme-toggle";

type MenuLink = { href: string; label: string };

// Phones and small tablets: everything the desktop header offers, in a sheet from the right.
// Every link closes it (SheetClose); so does searching.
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
        <Button variant="ghost" size="icon" aria-label="Open menu">
          <MenuIcon className="size-5" aria-hidden />
        </Button>
      </SheetTrigger>
      <SheetContent title="Menu">
        <div className="flex flex-col gap-8 px-5 py-6">
          <Form action="/events" role="search" onSubmit={() => setOpen(false)}>
            <label htmlFor="mobile-q" className="sr-only">
              Search events
            </label>
            <div className="relative">
              <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input id="mobile-q" name="q" type="search" placeholder="Search events, artists, venues" className="h-12 pl-9" />
            </div>
          </Form>

          {user ? (
            <Section title="Your account">
              <p className="flex items-center gap-3 pb-2">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-foreground text-sm font-semibold text-background" aria-hidden>
                  {initials(user.name)}
                </span>
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{user.name}</span>
                  <span className="block truncate text-sm text-muted-foreground">{user.email}</span>
                </span>
              </p>
              {accountLinks(user).map(({ href, label, icon: Icon }) => (
                <NavItem key={href} href={href}>
                  <Icon className="size-4 text-muted-foreground" aria-hidden />
                  {label}
                </NavItem>
              ))}
            </Section>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <Button asChild variant="outline" size="lg">
                <Link href="/login">Sign in</Link>
              </Button>
              <Button asChild variant="ink" size="lg">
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

          {categories.length > 0 && (
            <Section title="Categories">
              <div className="grid grid-cols-2 gap-x-4">
                {categories.map((link) => (
                  <NavItem key={link.href} href={link.href}>
                    {link.label}
                  </NavItem>
                ))}
              </div>
            </Section>
          )}

          <Section title="Cities">
            <div className="grid grid-cols-2 gap-x-4">
              {cities.map((link) => (
                <NavItem key={link.href} href={link.href}>
                  {link.label}
                </NavItem>
              ))}
            </div>
          </Section>

          <Section title="Organizers">
            <NavItem href={user?.role === "organizer" ? "/organizer" : "/organizer/onboarding"}>
              {user?.role === "organizer" ? "Organizer dashboard" : "Sell tickets on CronTicket"}
            </NavItem>
          </Section>

          <div className="flex items-center justify-between border-t pt-5">
            <span className="text-sm text-muted-foreground">Appearance</span>
            <ThemeToggle />
          </div>

          {user && (
            <Button variant="outline" size="lg" disabled={pending} onClick={() => void signOut()}>
              <LogOutIcon aria-hidden />
              {pending ? "Signing out…" : "Sign out"}
            </Button>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col">
      <h2 className="eyebrow mb-2 text-muted-foreground">{title}</h2>
      {children}
    </section>
  );
}

function NavItem({ href, children }: { href: string; children: ReactNode }) {
  return (
    <SheetClose asChild>
      <Link href={href} className="flex min-h-11 items-center gap-3 border-b border-border/60 text-[0.9375rem] font-medium hover:text-primary">
        {children}
      </Link>
    </SheetClose>
  );
}

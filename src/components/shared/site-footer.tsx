import Link from "next/link";

import { LogoMark } from "@/components/shared/logo-mark";

const COLUMNS = [
  {
    title: "Discover",
    links: [
      { label: "All events", href: "/events" },
      { label: "This weekend", href: "/events?when=weekend" },
      { label: "Free events", href: "/events?price=free" },
      { label: "Online events", href: "/events?format=online" },
    ],
  },
  {
    title: "Cities",
    links: ["Lagos", "Abuja", "Ibadan", "Port Harcourt", "Enugu"].map((city) => ({
      label: city,
      href: `/events?city=${encodeURIComponent(city)}`,
    })),
  },
  {
    title: "Organizers",
    links: [
      { label: "Sell tickets on CronTicket", href: "/organizer/onboarding" },
      { label: "Organizer dashboard", href: "/organizer" },
    ],
  },
  {
    title: "Account",
    links: [
      { label: "Sign in", href: "/login" },
      { label: "Create account", href: "/register" },
      { label: "My account", href: "/account" },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="mt-16 border-t bg-card">
      <div className="mx-auto grid w-full max-w-6xl gap-10 px-4 py-12 sm:px-6 lg:grid-cols-3">
        <div className="flex flex-col gap-3">
          <Link href="/" className="flex items-center gap-2 font-heading text-lg font-bold">
            <LogoMark />
            CronTicket
          </Link>
          <p className="max-w-xs text-sm text-muted-foreground">
            Discover concerts, parties, conferences and festivals across Nigeria, and get your ticket in minutes.
          </p>
        </div>
        <nav aria-label="Footer" className="grid grid-cols-2 gap-8 sm:grid-cols-4 lg:col-span-2">
          {COLUMNS.map((column) => (
            <div key={column.title}>
              <h2 className="text-sm font-semibold">{column.title}</h2>
              <ul className="mt-3 flex flex-col gap-2">
                {column.links.map((link) => (
                  <li key={link.href}>
                    <Link href={link.href} className="text-sm text-muted-foreground hover:text-foreground">
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      </div>
      <div className="border-t">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap justify-between gap-2 px-4 py-6 text-xs text-muted-foreground sm:px-6">
          <p>CronTicket · Discover. Book. Attend.</p>
          <Link href="/refund-policy" className="hover:text-foreground">
            Refund policy
          </Link>
        </div>
      </div>
    </footer>
  );
}

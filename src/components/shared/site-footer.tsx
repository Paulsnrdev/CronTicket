import Link from "next/link";

import { LogoMark } from "@/components/shared/logo-mark";

const COLUMNS = [
  {
    title: "Discover",
    desktopOnly: true,
    links: [
      { label: "All events", href: "/events" },
      { label: "This weekend", href: "/events?when=weekend" },
      { label: "Free events", href: "/events?price=free" },
      { label: "Online events", href: "/events?format=online" },
    ],
  },
  {
    title: "Cities",
    desktopOnly: true,
    links: ["Lagos", "Abuja", "Ibadan", "Port Harcourt", "Enugu"].map((city) => ({
      label: city,
      href: `/events?city=${encodeURIComponent(city)}`,
    })),
  },
  {
    title: "Organizers",
    desktopOnly: false,
    links: [
      { label: "Sell tickets on CronTicket", href: "/organizer/onboarding" },
      { label: "Organizer dashboard", href: "/organizer" },
      { label: "Pricing policy", href: "/pricing" },
    ],
  },
  {
    title: "CronTicket",
    desktopOnly: false,
    links: [
      { label: "About", href: "/about" },
      { label: "Help and FAQs", href: "/help" },
      { label: "Contact us", href: "/contact" },
      { label: "My account", href: "/account" },
    ],
  },
];

const LEGAL = [
  { label: "Terms of use", href: "/terms" },
  { label: "Privacy policy", href: "/privacy" },
  { label: "Refund policy", href: "/refund-policy" },
];

export function SiteFooter() {
  return (
    <footer className="mt-16 border-t bg-card">
      <div className="mx-auto grid w-full max-w-6xl gap-8 px-4 py-10 sm:px-6 lg:grid-cols-12 lg:gap-12 lg:py-12">
        <div className="flex flex-col gap-3 lg:col-span-4">
          <Link href="/" className="flex items-center gap-2 font-heading text-lg font-bold">
            <LogoMark />
            CronTicket
          </Link>
          <p className="max-w-xs text-sm leading-relaxed text-muted-foreground">
            Discover concerts, parties, conferences and festivals across Nigeria, and get your ticket in minutes.
          </p>
        </div>

        <nav aria-label="Footer" className="grid grid-cols-2 gap-8 lg:col-span-8 lg:grid-cols-4">
          {COLUMNS.map((column) => (
            <div key={column.title} className={column.desktopOnly ? "hidden lg:block" : undefined}>
              <h2 className="text-sm font-semibold">{column.title}</h2>
              <ul className="mt-3 flex flex-col gap-2.5">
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
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-3 px-4 py-6 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p>CronTicket · Discover. Book. Attend.</p>
          <nav aria-label="Legal" className="flex flex-wrap gap-x-5 gap-y-2">
            {LEGAL.map((link) => (
              <Link key={link.href} href={link.href} className="hover:text-foreground">
                {link.label}
              </Link>
            ))}
          </nav>
        </div>
      </div>
    </footer>
  );
}

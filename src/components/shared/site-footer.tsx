import Link from "next/link";

import { LogoMark } from "@/components/shared/logo-mark";
import { ThemeToggle } from "@/components/shared/theme-toggle";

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
    title: "CronTicket",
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

// An obsidian band that closes every public page; the tagline is set large as the sign-off.
export function SiteFooter() {
  return (
    <footer className="dark mt-24">
      <div className="page-container grid gap-12 py-16 lg:grid-cols-12 lg:py-20">
        <div className="flex flex-col gap-6 lg:col-span-4">
          <Link href="/" className="flex items-center gap-2 text-lg font-semibold tracking-tight">
            <LogoMark />
            CronTicket
          </Link>
          <p className="display text-4xl sm:text-5xl">
            Discover. Book. <em className="text-primary">Attend.</em>
          </p>
          <p className="max-w-xs text-sm text-muted-foreground">
            Concerts, parties, conferences and festivals across Nigeria. Your ticket in minutes.
          </p>
        </div>
        <nav aria-label="Footer" className="grid grid-cols-2 gap-8 sm:grid-cols-4 lg:col-span-8">
          {COLUMNS.map((column) => (
            <div key={column.title}>
              <h2 className="eyebrow text-muted-foreground">{column.title}</h2>
              <ul className="mt-4 flex flex-col gap-2.5">
                {column.links.map((link) => (
                  <li key={link.href}>
                    <Link href={link.href} className="text-sm text-foreground/85 hover:text-primary">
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
        <div className="page-container flex flex-wrap items-center justify-between gap-4 py-6 text-xs text-muted-foreground">
          <p>© CronTicket</p>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <nav aria-label="Legal" className="flex flex-wrap gap-x-5 gap-y-2">
              {LEGAL.map((link) => (
                <Link key={link.href} href={link.href} className="hover:text-foreground">
                  {link.label}
                </Link>
              ))}
            </nav>
            <ThemeToggle />
          </div>
        </div>
      </div>
    </footer>
  );
}

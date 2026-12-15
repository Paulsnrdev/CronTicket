"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

export type SectionLink = { href: string; label: string; extra?: ReactNode };

// Tabs across the top of a signed-in area. The first link is the area's home and is only
// active on its own page; the others stay active on everything beneath them.
export function SectionNav({ label, links }: { label: string; links: SectionLink[] }) {
  const pathname = usePathname();
  const home = links[0]?.href;
  return (
    <nav aria-label={label} className="-mx-4 mb-8 overflow-x-auto border-b px-4 sm:mx-0 sm:px-0">
      <ul className="flex gap-6">
        {links.map(({ href, label: text, extra }) => {
          const active = href === home ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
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
                {text}
                {extra}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

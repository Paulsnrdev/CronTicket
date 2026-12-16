"use client";

import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment, type ReactNode } from "react";

import { cn } from "@/lib/utils";

export type SideNavGroup = { title?: string; links: { href: string; label: string; icon: LucideIcon }[] };

// A signed-in area's sections: a sidebar on desktop, a scrolling row of tabs on phones. The first
// link is the area's home and is only active on its own page; the others stay active beneath them.
export function SideNav({ label, groups, footer }: { label: string; groups: SideNavGroup[]; footer?: ReactNode }) {
  const pathname = usePathname();
  const home = groups[0]?.links[0]?.href;

  return (
    <nav aria-label={label} className="min-w-0 lg:sticky lg:top-22 lg:self-start">
      <ul className="-mx-4 flex gap-1 overflow-x-auto border-b px-4 pb-px lg:mx-0 lg:flex-col lg:border-b-0 lg:px-0">
        {groups.map((group, index) => (
          <Fragment key={group.title ?? index}>
            {group.title && (
              <li aria-hidden className="hidden px-3 pt-5 pb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase lg:block">
                {group.title}
              </li>
            )}
            {group.links.map(({ href, label: text, icon: Icon }) => {
              const active = href === home ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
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
                    {text}
                  </Link>
                </li>
              );
            })}
          </Fragment>
        ))}
      </ul>
      {footer}
    </nav>
  );
}

"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

// Icons are passed as elements (not components) because the navs are built on the server.
export type SectionLink = { href: string; label: string; icon?: ReactNode; extra?: ReactNode };
export type SectionGroup = { title?: string; links: SectionLink[] };

// The navigation of a signed-in area: a vertical list in the sidebar from laptop width, a
// scrollable tab strip under the header on smaller screens. A link stays active on everything beneath
// it, except the first (the area's home), which is only active on its own page. When two links match
// (/wallet and /wallet/accounts), the longer one wins.
export function SectionNav({ label, groups }: { label: string; groups: SectionGroup[] }) {
  const pathname = usePathname();
  const links = groups.flatMap((group) => group.links);
  const home = links[0]?.href;
  const matches = (href: string) => (href === home ? pathname === href : pathname === href || pathname.startsWith(`${href}/`));
  const current = links
    .map((link) => link.href)
    .filter(matches)
    .sort((a, b) => b.length - a.length)[0];
  const isActive = (href: string) => href === current;

  return (
    <nav aria-label={label}>
      {/* Phones and tablets */}
      <ul className="no-scrollbar -mx-4 flex gap-1 overflow-x-auto border-b px-4 sm:-mx-6 sm:px-6 lg:hidden">
        {links.map(({ href, label: text, extra }) => {
          const active = isActive(href);
          return (
            <li key={href} className="shrink-0">
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "-mb-px inline-flex h-12 items-center border-b-2 px-2 text-sm font-medium whitespace-nowrap",
                  active ? "border-foreground text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                {text}
                {extra}
              </Link>
            </li>
          );
        })}
      </ul>

      {/* Laptops and up */}
      <div className="hidden flex-col gap-6 lg:flex">
        {groups.map((group, i) => (
          <div key={group.title ?? i} className="flex flex-col gap-1">
            {group.title && <p className="eyebrow mb-1 px-3 text-muted-foreground">{group.title}</p>}
            <ul className="flex flex-col gap-0.5">
              {group.links.map(({ href, label: text, icon, extra }) => {
                const active = isActive(href);
                return (
                  <li key={href}>
                    <Link
                      href={href}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "flex h-9 items-center gap-2.5 rounded-md px-3 text-sm [&_svg]:size-4 [&_svg]:shrink-0",
                        active
                          ? "bg-foreground/7 font-semibold text-foreground [&_svg]:text-primary"
                          : "text-muted-foreground hover:bg-foreground/4 hover:text-foreground",
                      )}
                    >
                      {icon}
                      <span className="flex-1 truncate">{text}</span>
                      {extra}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
    </nav>
  );
}

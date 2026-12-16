"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, type ReactNode } from "react";

// Header link with an underline that grows in on hover. With `section`, it stays underlined
// (and is announced as the current page) anywhere under that path.
export const navLinkClass =
  "relative py-1 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground aria-[current=page]:text-foreground after:absolute after:inset-x-0 after:-bottom-0.5 after:h-0.5 after:origin-left after:scale-x-0 after:rounded-full after:bg-primary after:transition-transform after:duration-300 hover:after:scale-x-100 aria-[current=page]:after:scale-x-100";

type NavLinkProps = { href: string; section?: string; children: ReactNode };

// The path is request data, so the prerendered shell has the plain link and the current-page
// state fills in at request time.
export function NavLink({ href, section, children }: NavLinkProps) {
  const link = (
    <Link href={href} className={navLinkClass}>
      {children}
    </Link>
  );
  if (section === undefined) return link;
  return (
    <Suspense fallback={link}>
      <SectionLink href={href} section={section}>
        {children}
      </SectionLink>
    </Suspense>
  );
}

function SectionLink({ href, section, children }: NavLinkProps & { section: string }) {
  const pathname = usePathname();
  const current = pathname === section || pathname.startsWith(`${section}/`);
  return (
    <Link href={href} aria-current={current ? "page" : undefined} className={navLinkClass}>
      {children}
    </Link>
  );
}

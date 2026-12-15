import { SearchIcon, TicketIcon } from "lucide-react";
import Form from "next/form";
import Link from "next/link";
import { Suspense } from "react";

import { LogoMark } from "@/components/shared/logo-mark";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { eventsHref } from "@/features/discovery/filters";
import { getCategories } from "@/features/discovery/queries";
import { getUnreadCount } from "@/features/notifications/unread";
import { POPULAR_CITIES } from "@/lib/nigeria";
import { getCurrentUser } from "@/server/session";

import { AccountMenu, LinksMenu } from "./header-menus";
import { MobileNav } from "./mobile-nav";

const DISCOVER = [
  { href: "/events", label: "All events" },
  { href: eventsHref({ when: "weekend" }), label: "This weekend" },
  { href: eventsHref({ price: "free" }), label: "Free events" },
  { href: eventsHref({ format: "online" }), label: "Online events" },
];

const CITIES = POPULAR_CITIES.slice(0, 8).map((city) => ({ href: eventsHref({ city }), label: city }));

const navLink =
  "inline-flex h-9 items-center rounded-md px-3 text-sm font-medium text-foreground/80 hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-none";

async function categoryLinks() {
  const categories = await getCategories();
  return categories.map((category) => ({ href: eventsHref({ category: category.slug }), label: category.name }));
}

async function CategoriesMenu() {
  return <LinksMenu label="Categories" links={await categoryLinks()} />;
}

// Reads the session, so it streams in while the rest of the header renders instantly.
async function HeaderActions() {
  const [user, categories] = await Promise.all([getCurrentUser(), categoryLinks()]);
  const headerUser = user ? { name: user.name, email: user.email, role: user.role, unread: await getUnreadCount(user.id) } : null;
  const isOrganizer = user?.role === "organizer";

  return (
    <>
      <div className="hidden items-center gap-1 md:flex">
        {user?.role !== "admin" && (
          <Link href={isOrganizer ? "/organizer" : "/organizer/onboarding"} className={navLink}>
            {isOrganizer ? "Organizer" : "Sell tickets"}
          </Link>
        )}
        {headerUser ? (
          <>
            {user?.role === "admin" && (
              <Link href="/ocean" className={navLink}>
                Admin
              </Link>
            )}
            <Link href="/account/tickets" className={`${navLink} hidden lg:inline-flex`}>
              My tickets
            </Link>
            <span className="ml-2">
              <AccountMenu user={headerUser} />
            </span>
          </>
        ) : (
          <>
            <Link href="/login" className={navLink}>
              Sign in
            </Link>
            <Button asChild variant="ink" className="ml-2">
              <Link href="/register">Sign up</Link>
            </Button>
          </>
        )}
      </div>

      <div className="flex items-center md:hidden">
        <Button asChild variant="ghost" size="icon" aria-label="Search events">
          <Link href="/events">
            <SearchIcon className="size-5" aria-hidden />
          </Link>
        </Button>
        {/* At the door, tickets are one tap away. */}
        {headerUser && (
          <Button asChild variant="ghost" size="icon" aria-label="My tickets">
            <Link href="/account/tickets">
              <TicketIcon className="size-5" aria-hidden />
            </Link>
          </Button>
        )}
        <MobileNav user={headerUser} discover={DISCOVER} categories={categories} cities={CITIES} />
      </div>
    </>
  );
}

// Compact search in the bar, from tablet width up. Phones search from the menu or the explore page.
function HeaderSearch() {
  return (
    <Form action="/events" role="search" className="relative hidden w-56 md:block lg:w-48 xl:w-72">
      <label htmlFor="header-q" className="sr-only">
        Search events
      </label>
      <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
      <input
        id="header-q"
        name="q"
        type="search"
        placeholder="Search events"
        className="h-9 w-full rounded-full border border-transparent bg-muted pr-3 pl-9 text-sm outline-none placeholder:text-muted-foreground hover:border-foreground/15 focus-visible:border-ring focus-visible:bg-card focus-visible:ring-3 focus-visible:ring-ring/25"
      />
    </Form>
  );
}

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b bg-background">
      <div className="page-container flex h-16 items-center gap-4 lg:gap-6">
        <Link href="/" className="flex shrink-0 items-center gap-2 text-[1.0625rem] font-semibold tracking-tight">
          <LogoMark />
          CronTicket
        </Link>

        <nav aria-label="Main" className="hidden items-center lg:flex">
          <Link href="/events" className={navLink}>
            Discover
          </Link>
          <Suspense fallback={<span className={navLink}>Categories</span>}>
            <CategoriesMenu />
          </Suspense>
          <LinksMenu label="Cities" links={CITIES} />
          <Link href={eventsHref({ when: "weekend" })} className={`${navLink} hidden xl:inline-flex`}>
            This weekend
          </Link>
        </nav>

        <div className="ml-auto flex items-center gap-3">
          <HeaderSearch />
          <Suspense fallback={<Skeleton className="h-9 w-24 md:w-56" />}>
            <HeaderActions />
          </Suspense>
        </div>
      </div>
    </header>
  );
}

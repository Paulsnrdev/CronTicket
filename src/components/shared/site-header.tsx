import Link from "next/link";
import { Suspense } from "react";

import { LogoMark } from "@/components/shared/logo-mark";
import { MobileNav } from "@/components/shared/mobile-nav";
import { ThemeToggle } from "@/components/shared/theme-toggle";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { eventsHref } from "@/features/discovery/filters";
import { getCategories } from "@/features/discovery/queries";
import { UnreadCount } from "@/features/notifications/components/unread-count";
import { getUnreadCount } from "@/features/notifications/unread";
import { POPULAR_CITIES } from "@/lib/nigeria";
import { getCurrentUser } from "@/server/session";

const DISCOVER = [
  { href: "/events", label: "All events" },
  { href: eventsHref({ when: "weekend" }), label: "This weekend" },
  { href: eventsHref({ price: "free" }), label: "Free events" },
  { href: eventsHref({ format: "online" }), label: "Online events" },
];

const CITIES = POPULAR_CITIES.slice(0, 8).map((city) => ({ href: eventsHref({ city }), label: city }));

// Reads the session, so it streams in while the rest of the header renders instantly.
async function AuthNav() {
  const user = await getCurrentUser();

  if (!user) {
    return (
      <>
        <Button variant="ghost" asChild>
          <Link href="/login">Sign in</Link>
        </Button>
        <Button asChild>
          <Link href="/register">Create account</Link>
        </Button>
      </>
    );
  }

  const unread = await getUnreadCount(user.id);

  return (
    <>
      {user.role === "organizer" && (
        <Button variant="ghost" asChild>
          <Link href="/organizer">Organizer</Link>
        </Button>
      )}
      {user.role === "admin" && (
        <Button variant="ghost" asChild>
          <Link href="/ocean">Admin</Link>
        </Button>
      )}
      <Button variant="outline" asChild>
        <Link href={unread > 0 ? "/account/notifications" : "/account"}>
          My account
          {unread > 0 && <UnreadCount count={unread} />}
        </Link>
      </Button>
    </>
  );
}

// Phones get the menu instead of the account buttons, which don't fit beside the logo.
async function PhoneNav() {
  const [user, categories] = await Promise.all([getCurrentUser(), getCategories()]);
  const headerUser = user ? { name: user.name, email: user.email, role: user.role, unread: await getUnreadCount(user.id) } : null;
  const categoryLinks = categories.map((category) => ({ href: eventsHref({ category: category.slug }), label: category.name }));
  return <MobileNav user={headerUser} discover={DISCOVER} categories={categoryLinks} cities={CITIES} />;
}

export function SiteHeader() {
  return (
    <header className="border-b">
      <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-6">
          <Link href="/" className="flex items-center gap-2 font-heading text-lg font-bold">
            <LogoMark />
            CronTicket
          </Link>
          {/* Hidden on phones, where the homepage search does the same job and space is tight. */}
          <Link href="/events" className="hidden text-sm font-medium text-muted-foreground hover:text-foreground sm:block">
            Explore events
          </Link>
        </div>
        <nav aria-label="Account" className="hidden items-center gap-2 sm:flex">
          <Suspense fallback={<Skeleton className="h-8 w-28" />}>
            <AuthNav />
          </Suspense>
          <ThemeToggle />
        </nav>
        <div className="sm:hidden">
          <Suspense fallback={<Skeleton className="size-10" />}>
            <PhoneNav />
          </Suspense>
        </div>
      </div>
    </header>
  );
}

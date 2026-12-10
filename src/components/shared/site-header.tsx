import Link from "next/link";
import { Suspense } from "react";

import { LogoMark } from "@/components/shared/logo-mark";
import { ThemeToggle } from "@/components/shared/theme-toggle";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { UnreadCount } from "@/features/notifications/components/unread-count";
import { getUnreadCount } from "@/features/notifications/unread";
import { getCurrentUser } from "@/server/session";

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
        <nav aria-label="Account" className="flex items-center gap-2">
          <Suspense fallback={<Skeleton className="h-8 w-28" />}>
            <AuthNav />
          </Suspense>
          <ThemeToggle />
        </nav>
      </div>
    </header>
  );
}

import Link from "next/link";

import { Button } from "@/components/ui/button";

export function NotFoundMessage() {
  return (
    <div className="page-container flex flex-1 flex-col items-start justify-center gap-6 py-20 sm:py-28">
      <p className="eyebrow text-primary">Error 404</p>
      <h1 className="display max-w-3xl text-6xl sm:text-7xl">This page isn&apos;t on the guest list.</h1>
      <p className="max-w-xl text-lg text-muted-foreground">
        The page you&apos;re looking for doesn&apos;t exist or is no longer available. The event may have been removed, or the link
        may be mistyped.
      </p>
      <div className="flex flex-wrap gap-3">
        <Button asChild size="lg">
          <Link href="/events">Explore events</Link>
        </Button>
        <Button asChild size="lg" variant="outline">
          <Link href="/">Go to the homepage</Link>
        </Button>
      </div>
    </div>
  );
}

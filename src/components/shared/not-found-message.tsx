import Link from "next/link";

import { Button } from "@/components/ui/button";

export function NotFoundMessage() {
  return (
    <div className="mx-auto flex w-full max-w-xl flex-1 flex-col items-center justify-center px-4 py-20 text-center">
      <p className="text-sm font-semibold text-primary">404</p>
      <h1 className="mt-2 text-3xl font-extrabold">Page not found</h1>
      <p className="mt-3 text-muted-foreground">
        The page you&apos;re looking for doesn&apos;t exist or is no longer available. The event may have
        been removed, or the link may be mistyped.
      </p>
      <Button asChild size="lg" className="mt-8">
        <Link href="/events">Explore events</Link>
      </Button>
    </div>
  );
}

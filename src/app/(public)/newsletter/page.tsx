import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = { title: "Newsletter", robots: { index: false } };

async function Status({ searchParams }: Pick<PageProps<"/newsletter">, "searchParams">) {
  const { status } = await searchParams;
  const confirmed = status === "confirmed";

  return (
    <>
      <h1 className="display text-4xl sm:text-5xl">{confirmed ? "You're subscribed" : "This link didn't work"}</h1>
      <p className="mt-3 text-muted-foreground">
        {confirmed
          ? "Thanks for confirming. We'll send you new events, early tickets and offers near you."
          : "The confirmation link is invalid or incomplete. Sign up again from the homepage and use the newest email."}
      </p>
    </>
  );
}

export default function NewsletterPage(props: PageProps<"/newsletter">) {
  return (
    <div className="mx-auto w-full max-w-xl px-4 py-20 text-center sm:px-6 sm:py-28">
      <Suspense fallback={<Skeleton className="mx-auto h-9 w-64" />}>
        <Status searchParams={props.searchParams} />
      </Suspense>
      <Button asChild size="lg" className="mt-8">
        <Link href="/events">Explore events</Link>
      </Button>
    </div>
  );
}

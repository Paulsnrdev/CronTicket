import { TicketIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";

import { PageSkeleton } from "@/components/shared/skeletons";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db";
import { ResendVerification } from "@/features/auth/components/resend-verification";
import { SignOutButton } from "@/features/auth/components/sign-out-button";
import { maskEmail } from "@/features/payments/queries";
import { AcceptTransferButton } from "@/features/transfers/components/transfer-buttons";
import { transferTokenSchema } from "@/features/transfers/schemas";
import { getTransferByToken } from "@/features/transfers/service";
import { formatEventRange } from "@/lib/dates";
import { getCurrentUser } from "@/server/session";

// The link in a transfer email works like a key: keep it out of search engines and Referer headers.
export const metadata: Metadata = { title: "Accept a ticket", robots: { index: false }, referrer: "no-referrer" };

export default function TransferPage(props: PageProps<"/transfers/[token]">) {
  return (
    <div className="mx-auto w-full max-w-xl px-4 py-16 sm:px-6 sm:py-24">
      <Suspense fallback={<PageSkeleton />}>
        <Transfer params={props.params} />
      </Suspense>
    </div>
  );
}

async function Transfer({ params }: Pick<PageProps<"/transfers/[token]">, "params">) {
  // Reads the clock to decide whether the link has expired.
  await connection();
  const token = transferTokenSchema.safeParse((await params).token);
  if (!token.success) notFound();
  const [transfer, user] = await Promise.all([getTransferByToken(getDb(), token.data), getCurrentUser()]);
  if (!transfer) notFound();

  const { event } = transfer;
  const details = (
    <div className="panel flex flex-col gap-1 p-5 text-left">
      <p className="font-semibold">{event.title}</p>
      <p className="text-sm text-muted-foreground">{formatEventRange(event.startsAt, event.endsAt, event.timezone)}</p>
      <p className="text-sm">{transfer.tierName}</p>
    </div>
  );
  const here = `/transfers/${token.data}`;
  const sentTo = maskEmail(transfer.toEmail);

  if (transfer.status === "accepted") {
    return (
      <Shell title="This ticket has been accepted" details={details}>
        <p className="text-muted-foreground">It now belongs to whoever accepted it.</p>
        {user && (
          <Button asChild variant="outline">
            <Link href="/account/tickets">My tickets</Link>
          </Button>
        )}
      </Shell>
    );
  }
  if (transfer.status === "cancelled") {
    return (
      <Shell title="This transfer was cancelled" details={details}>
        <p className="text-muted-foreground">{transfer.senderName ?? "The sender"} took the ticket back. Ask them to send it again.</p>
      </Shell>
    );
  }
  if (transfer.status === "expired" || transfer.expiresAt <= new Date()) {
    return (
      <Shell title="This link has expired" details={details}>
        <p className="text-muted-foreground">Ask {transfer.senderName ?? "the sender"} to send the ticket again.</p>
      </Shell>
    );
  }

  const title = `${transfer.senderName ?? "Someone"} sent you a ticket`;
  if (!user) {
    return (
      <Shell title={title} details={details}>
        <p className="text-muted-foreground">
          It was sent to <span className="font-semibold text-foreground">{sentTo}</span>. Sign in with that email to accept it.
          New to CronTicket? Create a free account with that email, confirm it, then open this link again.
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          <Button asChild size="lg">
            <Link href={`/login?next=${encodeURIComponent(here)}`}>Sign in</Link>
          </Button>
          <Button asChild size="lg" variant="outline">
            <Link href="/register">Create account</Link>
          </Button>
        </div>
      </Shell>
    );
  }
  if (user.email !== transfer.toEmail) {
    return (
      <Shell title={title} details={details}>
        <p className="text-muted-foreground">
          It was sent to <span className="font-semibold text-foreground">{sentTo}</span>, but you&apos;re signed in as {user.email}.
          Sign out, then sign in with the email it was sent to.
        </p>
        <SignOutButton />
      </Shell>
    );
  }
  if (!user.emailVerified) {
    return (
      <Shell title={title} details={details}>
        <p className="text-muted-foreground">Confirm your email address first, then open this link again.</p>
        <ResendVerification email={user.email} />
      </Shell>
    );
  }
  return (
    <Shell title={title} details={details}>
      <p className="text-muted-foreground">Accept it and the ticket moves to your account, in your name, with its own QR code.</p>
      <AcceptTransferButton token={token.data} />
    </Shell>
  );
}

function Shell({ title, details, children }: { title: string; details: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-5 text-center">
      <span className="flex size-14 items-center justify-center rounded-full bg-primary/10 text-primary">
        <TicketIcon className="size-7" aria-hidden />
      </span>
      <h1 className="display text-4xl sm:text-5xl">{title}</h1>
      <div className="w-full">{details}</div>
      {children}
    </div>
  );
}

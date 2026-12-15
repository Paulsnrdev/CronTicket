import { ScanLineIcon } from "lucide-react";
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
import { AcceptInviteButton } from "@/features/scanner/components/accept-invite-button";
import { inviteTokenSchema } from "@/features/scanner/schemas";
import { getInviteByToken } from "@/features/scanner/staff";
import { formatEventRange } from "@/lib/dates";
import { getCurrentUser } from "@/server/session";

// The link in an invitation email works like a key: keep it out of search engines and Referer headers.
export const metadata: Metadata = { title: "Scanner invitation", robots: { index: false }, referrer: "no-referrer" };

export default function ScannerInvitePage(props: PageProps<"/scanner-invites/[token]">) {
  return (
    <div className="mx-auto w-full max-w-xl px-4 py-16 sm:px-6 sm:py-24">
      <Suspense fallback={<PageSkeleton />}>
        <Invite params={props.params} />
      </Suspense>
    </div>
  );
}

async function Invite({ params }: Pick<PageProps<"/scanner-invites/[token]">, "params">) {
  // Reads the clock to decide whether the link has expired.
  await connection();
  const token = inviteTokenSchema.safeParse((await params).token);
  if (!token.success) notFound();
  const [invite, user] = await Promise.all([getInviteByToken(getDb(), token.data), getCurrentUser()]);
  // Unknown, withdrawn or already used: a used link has nothing left to show.
  if (!invite) notFound();

  const { event } = invite;
  const details = (
    <div className="panel flex flex-col gap-1 p-5 text-left">
      <p className="font-semibold">{event.title}</p>
      <p className="text-sm text-muted-foreground">{formatEventRange(event.startsAt, event.endsAt, event.timezone)}</p>
    </div>
  );
  const here = `/scanner-invites/${token.data}`;
  const sentTo = maskEmail(invite.email);
  const title = `${invite.organizerName} invited you to scan tickets`;

  if (invite.expiresAt <= new Date()) {
    return (
      <Shell title="This invitation has expired" details={details}>
        <p className="text-muted-foreground">Ask {invite.organizerName} to send a new one.</p>
      </Shell>
    );
  }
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
  if (user.email !== invite.email) {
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
      <p className="text-muted-foreground">
        Accept and you can check people in at this event with your phone. You won&apos;t see sales or payouts, and the organizer can
        remove you at any time.
      </p>
      <AcceptInviteButton token={token.data} eventTitle={event.title} />
    </Shell>
  );
}

function Shell({ title, details, children }: { title: string; details: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-5 text-center">
      <span className="flex size-14 items-center justify-center rounded-full bg-primary/10 text-primary">
        <ScanLineIcon className="size-7" aria-hidden />
      </span>
      <h1 className="display text-4xl sm:text-5xl">{title}</h1>
      <div className="w-full">{details}</div>
      {children}
    </div>
  );
}

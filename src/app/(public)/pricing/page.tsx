import { ArrowRightIcon, CheckIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { Button } from "@/components/ui/button";
import { getDb } from "@/db";
import { getFeeSettings } from "@/features/checkout/settings";
import { MIN_PAYOUT_MINOR } from "@/features/wallet/schemas";
import { getSettlementDays } from "@/features/wallet/settlement";
import { formatMoney } from "@/lib/money";

export const metadata: Metadata = {
  title: "Pricing policy",
  description: "Simple, transparent pricing for free events, paid ticketed events, and custom event operations on CronTicket.",
  alternates: { canonical: "/pricing" },
};

export default function PricingPage() {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-12 px-4 py-12 sm:px-6 sm:py-16">
      <header className="flex max-w-2xl flex-col gap-3">
        <p className="text-sm font-semibold tracking-wide text-primary uppercase">Pricing</p>
        <h1 className="text-3xl font-extrabold tracking-tight text-balance sm:text-4xl">
          Simple, predictable pricing for every event
        </h1>
        <p className="text-lg text-pretty text-muted-foreground">
          Free events cost nothing. Paid events have a clear per ticket rate, with no hidden charges or setup fees.
        </p>
      </header>

      <Suspense fallback={<PricingCards commissionPercent="4.5%" commissionFlat="₦100" />}>
        <LivePricingCards />
      </Suspense>

      <section aria-labelledby="fee-details" className="grid gap-6 border-t pt-10 md:grid-cols-2">
        <div className="flex flex-col gap-2 rounded-2xl bg-card p-6 ring-1 ring-foreground/10">
          <h2 id="fee-details" className="text-lg font-semibold">
            Who pays the service fee
          </h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            For each paid event, you choose whether the CronTicket service fee is added to the buyer&apos;s total at
            checkout or deducted from your ticket revenue. Once tickets have sold on an event, this setting stays locked
            so buyers are treated consistently.
          </p>
        </div>

        <Suspense
          fallback={
            <div className="flex flex-col gap-2 rounded-2xl bg-card p-6 ring-1 ring-foreground/10">
              <h2 className="text-lg font-semibold">Payment processing and payouts</h2>
              <p className="text-sm leading-relaxed text-muted-foreground">
                Paystack payment processing is passed through at cost, and earnings settle directly to your Nigerian
                bank account.
              </p>
            </div>
          }
        >
          <ProcessingAndPayouts />
        </Suspense>
      </section>

      <p className="text-sm text-muted-foreground">
        Need details on cancellations or ticket refunds? Read our{" "}
        <Link href="/refund-policy" className="font-medium text-primary hover:underline">
          refund policy
        </Link>
        .
      </p>
    </div>
  );
}

async function LivePricingCards() {
  await connection();
  const { commissionBps, commissionFlatMinor } = await getFeeSettings(getDb());
  return <PricingCards commissionPercent={`${commissionBps / 100}%`} commissionFlat={formatMoney(commissionFlatMinor)} />;
}

function PricingCards({ commissionPercent, commissionFlat }: { commissionPercent: string; commissionFlat: string }) {
  return (
    <section aria-label="Pricing plans" className="grid gap-6 lg:grid-cols-3">
      {/* Free events */}
      <div className="flex flex-col justify-between gap-8 rounded-2xl bg-card p-6 ring-1 ring-foreground/10 sm:p-7">
        <div className="flex flex-col gap-4">
          <p className="text-xs font-semibold tracking-[0.14em] text-muted-foreground uppercase">Free events</p>
          <div>
            <p className="text-4xl font-extrabold tracking-tight">₦0</p>
            <p className="mt-1.5 text-sm text-muted-foreground">Per ticket, always.</p>
          </div>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Hosting a free event? We don&apos;t charge a single kobo. Create, share, and fill your seats completely
            free, with no catch.
          </p>
        </div>
        <Button asChild variant="outline" size="lg" className="w-full rounded-full">
          <Link href="/organizer/onboarding">
            Get Started
            <ArrowRightIcon aria-hidden />
          </Link>
        </Button>
      </div>

      {/* Ticket events */}
      <div className="flex flex-col justify-between gap-8 rounded-2xl bg-card p-6 ring-2 ring-primary/50 sm:p-7">
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold tracking-[0.14em] text-muted-foreground uppercase">Ticket events</p>
            <span className="rounded-full bg-primary px-2.5 py-0.5 text-xs font-semibold text-primary-foreground">
              Most Used
            </span>
          </div>
          <div>
            <p className="text-4xl font-extrabold tracking-tight">
              {commissionPercent}{" "}
              <span className="text-2xl font-bold text-muted-foreground">+ {commissionFlat}</span>
            </p>
            <p className="mt-1.5 text-sm text-muted-foreground">Per paid ticket sold.</p>
          </div>
          <p className="text-sm leading-relaxed text-muted-foreground">
            For regular ticketed events. We keep this predictable so organizers can plan profits clearly.
          </p>
        </div>
        <Button asChild size="lg" className="w-full rounded-full">
          <Link href="/organizer/onboarding">
            Get Started
            <ArrowRightIcon aria-hidden />
          </Link>
        </Button>
      </div>

      {/* Custom services */}
      <div className="flex flex-col justify-between gap-8 rounded-2xl bg-card p-6 ring-1 ring-foreground/10 sm:p-7">
        <div className="flex flex-col gap-4">
          <p className="text-xs font-semibold tracking-[0.14em] text-muted-foreground uppercase">Custom services</p>
          <div>
            <p className="text-3xl font-extrabold tracking-tight sm:text-4xl">Tailored Quote</p>
            <p className="mt-1.5 text-sm text-muted-foreground">For advanced event operations.</p>
          </div>
          <ul className="flex flex-col gap-2.5 text-sm text-muted-foreground">
            <li className="flex items-start gap-2.5">
              <CheckIcon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
              <span>Event wrist tags and printing services</span>
            </li>
            <li className="flex items-start gap-2.5">
              <CheckIcon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
              <span>Onsite ticketing support</span>
            </li>
            <li className="flex items-start gap-2.5">
              <CheckIcon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
              <span>Custom event operations setup</span>
            </li>
          </ul>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Reach out for a custom package based on your event size and support needs.
          </p>
        </div>
        <Button asChild variant="outline" size="lg" className="w-full rounded-full">
          <a
            href="https://wa.me/2347069094959?text=Hi%20CronTicket%2C%20I%27d%20like%20a%20custom%20quote%20for%20my%20event."
            target="_blank"
            rel="noopener noreferrer"
          >
            Chat on WhatsApp
            <ArrowRightIcon aria-hidden />
          </a>
        </Button>
      </div>
    </section>
  );
}

async function ProcessingAndPayouts() {
  await connection();
  const db = getDb();
  const [{ schedule }, days] = await Promise.all([getFeeSettings(db), getSettlementDays(db)]);

  return (
    <div className="flex flex-col gap-2 rounded-2xl bg-card p-6 ring-1 ring-foreground/10">
      <h2 className="text-lg font-semibold">Payment processing and payouts</h2>
      <p className="text-sm leading-relaxed text-muted-foreground">
        Paystack processing ({schedule.percentBps / 100}% + {formatMoney(schedule.flatMinor)} per order, flat fee
        waived under {formatMoney(schedule.flatWaivedBelowMinor)}, capped at {formatMoney(schedule.capMinor)}) is passed
        through at cost. Earnings settle {days} {days === 1 ? "day" : "days"} after each sale and can be withdrawn from{" "}
        {formatMoney(MIN_PAYOUT_MINOR)} to your Nigerian bank account.
      </p>
    </div>
  );
}

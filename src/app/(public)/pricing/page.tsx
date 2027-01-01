import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { InfoPage, InfoSection } from "@/components/shared/info-page";
import { getDb } from "@/db";
import { getFeeSettings } from "@/features/checkout/settings";
import { MIN_PAYOUT_MINOR } from "@/features/wallet/schemas";
import { getSettlementDays } from "@/features/wallet/settlement";
import { formatMoney } from "@/lib/money";

export const metadata: Metadata = {
  title: "Pricing policy",
  description: "Transparent fees for organizers and ticket buyers on CronTicket — free for free events, simple pricing for paid tickets.",
  alternates: { canonical: "/pricing" },
};

export default function PricingPage() {
  return (
    <InfoPage
      title="Pricing policy"
      intro={
        <p>
          Free events are completely free on CronTicket — no service fee, no payment processing fee, and no hidden
          charges. For paid tickets, our fees are simple and always shown clearly before checkout.
        </p>
      }
    >
      <InfoSection id="free-events" title="Free events">
        <p>
          Hosting a free event costs nothing for organizers and nothing for attendees. You get full access to event
          pages, QR code tickets, attendee lists, and the door scanner at no charge.
        </p>
      </InfoSection>

      <InfoSection id="paid-tickets" title="Paid tickets">
        <Suspense fallback={<p>A small service fee per paid ticket plus Paystack payment processing at cost.</p>}>
          <FeeBreakdown />
        </Suspense>
      </InfoSection>

      <InfoSection id="who-pays" title="Who pays the service fee">
        <p>
          For each event, the organizer chooses whether the CronTicket service fee is added to the buyer&apos;s total at
          checkout or deducted from the organizer&apos;s ticket revenue. Once tickets have sold on an event, this
          setting stays locked so buyers are treated consistently.
        </p>
      </InfoSection>

      <InfoSection id="payouts" title="Organizer payouts">
        <Suspense fallback={<p>Ticket earnings become available to withdraw to your Nigerian bank account after settlement.</p>}>
          <PayoutDetails />
        </Suspense>
      </InfoSection>

      <InfoSection id="refunds" title="Refunds and cancellations">
        <p>
          If an event is cancelled, buyers receive the ticket price back. Service and payment processing fees are not
          refunded, except for automatic full refunds on duplicate charges or oversold payments. Read our{" "}
          <Link href="/refund-policy" className="font-medium text-primary hover:underline">
            refund policy
          </Link>{" "}
          for full details.
        </p>
      </InfoSection>
    </InfoPage>
  );
}

// Platform settings change from /ocean, so read them per request rather than at build time.
async function FeeBreakdown() {
  await connection();
  const { commissionBps, commissionFlatMinor, schedule } = await getFeeSettings(getDb());

  return (
    <ul className="flex flex-col gap-3">
      <li className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
        <p className="font-semibold">CronTicket service fee</p>
        <p className="text-muted-foreground">
          {commissionBps / 100}% of the ticket price plus {formatMoney(commissionFlatMinor)} per paid ticket.
        </p>
      </li>
      <li className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
        <p className="font-semibold">Payment processing (Paystack)</p>
        <p className="text-muted-foreground">
          {schedule.percentBps / 100}% + {formatMoney(schedule.flatMinor)} per order (the{" "}
          {formatMoney(schedule.flatMinor)} flat fee is waived on orders under{" "}
          {formatMoney(schedule.flatWaivedBelowMinor)}, and the total processing fee is capped at{" "}
          {formatMoney(schedule.capMinor)}), passed through at cost.
        </p>
      </li>
    </ul>
  );
}

async function PayoutDetails() {
  await connection();
  const days = await getSettlementDays(getDb());

  return (
    <p>
      Earnings from paid tickets settle {days} {days === 1 ? "day" : "days"} after each sale. Once settled, you can
      withdraw any balance from {formatMoney(MIN_PAYOUT_MINOR)} directly to your Nigerian bank account from your{" "}
      <Link href="/organizer/wallet" className="font-medium text-primary hover:underline">
        organizer wallet
      </Link>
      .
    </p>
  );
}

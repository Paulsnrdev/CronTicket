import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";

import { InfoPage, InfoSection } from "@/components/shared/info-page";
import { getDb } from "@/db";
import { getFeeSettings } from "@/features/checkout/settings";
import { MIN_PAYOUT_MINOR } from "@/features/wallet/schemas";
import { getSettlementDays } from "@/features/wallet/settlement";
import { formatMoney } from "@/lib/money";

export const metadata: Metadata = {
  title: "Help and FAQs",
  description: "Answers about buying tickets, getting in, refunds, and selling tickets on CronTicket.",
  alternates: { canonical: "/help" },
};

function Question({ question, children }: { question: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <h3 className="font-semibold">{question}</h3>
      <div className="flex flex-col gap-2 text-muted-foreground">{children}</div>
    </div>
  );
}

export default function HelpPage() {
  return (
    <InfoPage
      title="Help and FAQs"
      intro={
        <p>
          Quick answers for people buying tickets and for organizers. Can&apos;t find yours?{" "}
          <Link href="/contact" className="font-medium text-primary hover:underline">
            Contact us
          </Link>
          .
        </p>
      }
    >
      <InfoSection id="buying" title="Buying tickets">
        <Question question="How do I buy a ticket?">
          <p>
            Open the event, choose your tickets and continue. We hold them for you for 12 minutes while you fill in your
            details and pay through Paystack, by card, bank transfer or USSD.
          </p>
        </Question>
        <Question question="Do I need an account?">
          <p>
            No. You can buy as a guest: your tickets come by email with a link to your order. If you later sign up with the
            same email, they appear in your account.
          </p>
        </Question>
        <Question question="What fees do I pay?">
          <p>
            Checkout shows every fee before you pay: the ticket price, a payment processing fee (what Paystack charges, at
            cost), and a service fee unless the organizer has chosen to cover it. Free tickets have no fees.
          </p>
        </Question>
        <Question question="I paid but didn't get my tickets.">
          <p>
            Check <Link href="/account/tickets">My tickets</Link> and your email, including spam. If you were charged twice,
            or the tickets sold out while you paid, we refund you in full automatically. Otherwise, contact us with your
            order reference.
          </p>
        </Question>
      </InfoSection>

      <InfoSection id="tickets" title="Your tickets and getting in">
        <Question question="Where are my tickets?">
          <p>
            In <Link href="/account/tickets">My tickets</Link> if you have an account, and always in your confirmation email.
            Each ticket has its own QR code, and you can download it as a PDF.
          </p>
        </Question>
        <Question question="What do I show at the door?">
          <p>
            The QR code, on your phone or printed. Each code lets one person in, once, so don&apos;t post pictures of your
            tickets: whoever gets to the door first gets in.
          </p>
        </Question>
        <Question question="I bought a table or group ticket. What do my friends show?">
          <p>Each person in the group gets their own ticket and QR code. Send each one to its owner.</p>
        </Question>
        <Question question="Can I give my ticket to someone else?">
          <p>
            Yes, if the organizer allows it: open the ticket in your account and send it to their email. They accept it
            with a CronTicket account using that email, and your copy stops working.
          </p>
        </Question>
      </InfoSection>

      <InfoSection id="refunds" title="Refunds">
        <Question question="Can I get a refund?">
          <p>
            It depends on the event&apos;s refund policy, shown on the event page and at checkout. If an event is cancelled,
            you always get the ticket price back. See the <Link href="/refund-policy">refund policy</Link>.
          </p>
        </Question>
      </InfoSection>

      <InfoSection id="organizers" title="Selling tickets">
        <Question question="How do I start?">
          <p>
            Create an account, confirm your email, then choose <Link href="/organizer/onboarding">Become an organizer</Link>.
            Set up your event and ticket types, then submit it: we review every event before it goes on sale.
          </p>
        </Question>
        <Question question="What does it cost?">
          <Suspense fallback={<p>A commission on each paid ticket. Free tickets cost nothing.</p>}>
            <Commission />
          </Suspense>
        </Question>
        <Question question="When do I get paid?">
          <Suspense fallback={<p>Sales become available to withdraw a few working days after each sale.</p>}>
            <Payouts />
          </Suspense>
        </Question>
        <Question question="How do I check guests in?">
          <p>
            Open your event and choose <strong>Scan tickets</strong> on your phone. To add helpers at other gates, invite
            them by email from the event&apos;s Scanners page: they can scan tickets for that event and nothing else.
          </p>
        </Question>
        <Question question="Can I sell tickets on my own website?">
          <p>Yes. Each event has a &ldquo;Sell on your website&rdquo; page with a snippet to paste into your site.</p>
        </Question>
      </InfoSection>
    </InfoPage>
  );
}

// Platform settings change from /ocean, so read them per request rather than at build time.
async function Commission() {
  await connection();
  const fees = await getFeeSettings(getDb());
  return (
    <p>
      {fees.commissionBps / 100}% of the ticket price plus {formatMoney(fees.commissionFlatMinor)} per paid ticket. For each
      event you choose who pays it: added to the buyer&apos;s total, or taken from your share. Free tickets cost nothing.
    </p>
  );
}

async function Payouts() {
  await connection();
  const days = await getSettlementDays(getDb());
  return (
    <p>
      Money from each sale becomes available to withdraw {days} working {days === 1 ? "day" : "days"} after the sale.
      Withdraw any amount from {formatMoney(MIN_PAYOUT_MINOR)} to a Nigerian bank account, once we&apos;ve verified your
      ID. A newly added bank account can be used 24 hours after you add it.
    </p>
  );
}

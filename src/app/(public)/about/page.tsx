import type { Metadata } from "next";
import Link from "next/link";

import { InfoList, InfoPage, InfoSection } from "@/components/shared/info-page";

export const metadata: Metadata = {
  title: "About CronTicket",
  description: "CronTicket is where people in Nigeria find events and buy tickets, and where organizers sell them and check guests in.",
  alternates: { canonical: "/about" },
};

export default function AboutPage() {
  return (
    <InfoPage
      title="About CronTicket"
      intro={
        <p>
          CronTicket is where people in Nigeria find concerts, parties, conferences and festivals, and buy their tickets in
          minutes. Organizers use it to sell tickets, check guests in at the door and get paid to their bank account.
        </p>
      }
    >
      <InfoSection id="buyers" title="For people going out">
        <p>
          Browse events by city, date and price, and pay with your card, a bank transfer or USSD through Paystack. Your
          tickets arrive straight away, each with its own QR code, in your account and by email. You can buy without an
          account, and the tickets join your account later if you sign up with the same email.
        </p>
        <p>
          Every event shows its refund policy and its full price, fees included, before you pay. No surprises at
          checkout.
        </p>
      </InfoSection>

      <InfoSection id="organizers" title="For organizers">
        <p>
          Create an event, add ticket types from early bird to tables for ten, and share your page or sell from your own
          website. On the day, your door team scans tickets with their phones: each ticket gets in once. Sales go into
          your CronTicket wallet, and you withdraw to any Nigerian bank account.
        </p>
        <p>
          <Link href="/organizer/onboarding">Start selling tickets</Link>
        </p>
      </InfoSection>

      <InfoSection id="trust" title="How we keep it safe">
        <InfoList>
          <li>We review every event before it goes on sale.</li>
          <li>Organizers confirm their identity with a government ID before they can be paid.</li>
          <li>Payments go through Paystack. We never see or store your card details.</li>
          <li>Each QR code is signed and gets in once, so fake tickets and second copies are turned away at the door.</li>
        </InfoList>
      </InfoSection>

      <InfoSection id="more" title="More">
        <p>
          Questions? See <Link href="/help">Help and FAQs</Link> or <Link href="/contact">contact us</Link>.
        </p>
      </InfoSection>
    </InfoPage>
  );
}

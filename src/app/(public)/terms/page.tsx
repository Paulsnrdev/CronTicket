import type { Metadata } from "next";
import Link from "next/link";

import { InfoList, InfoPage, InfoSection } from "@/components/shared/info-page";
import { LEGAL_NAME, LEGAL_UPDATED, SUPPORT_EMAIL } from "@/lib/site";

export const metadata: Metadata = {
  title: "Terms of use",
  description: "The rules for buying tickets, selling tickets and using CronTicket.",
  alternates: { canonical: "/terms" },
};

export default function TermsPage() {
  return (
    <InfoPage
      title="Terms of use"
      updated={LEGAL_UPDATED}
      intro={
        <p>
          These terms are the agreement between you and {LEGAL_NAME} (&ldquo;CronTicket&rdquo;, &ldquo;we&rdquo;) when you use
          CronTicket to find events, buy tickets or sell them. By using the site you accept them, so please read them.
        </p>
      }
    >
      <InfoSection id="what" title="1. What CronTicket does">
        <p>
          CronTicket is a marketplace. Organizers list their events and sell tickets through us; we take payment on their
          behalf, issue the tickets and pay the organizer. The organizer, not CronTicket, runs the event and is responsible
          for it: what happens there, its safety, and whether it goes ahead as described.
        </p>
      </InfoSection>

      <InfoSection id="accounts" title="2. Your account">
        <InfoList>
          <li>Give us your real name and an email address you can receive mail at.</li>
          <li>Keep your password to yourself. You&apos;re responsible for what happens in your account.</li>
          <li>You must be at least 13 to have an account. Some events have their own age limit, shown on the event page.</li>
          <li>
            You can delete your account from its settings page. Records of past orders stay, as explained in our{" "}
            <Link href="/privacy">privacy policy</Link>.
          </li>
        </InfoList>
      </InfoSection>

      <InfoSection id="buying" title="3. Buying tickets">
        <InfoList>
          <li>
            The price you pay is shown in full at checkout before you pay, including any service fee and the payment
            processing fee. Prices are in naira.
          </li>
          <li>Your order is confirmed once Paystack confirms your payment. Until then, tickets are only held for you.</li>
          <li>
            A ticket lets one person in, once. Keep its QR code private: whoever shows it first gets in, and we can&apos;t
            replace a ticket that someone else has used.
          </li>
          <li>
            Refunds follow the event&apos;s refund policy, shown before you buy, and our{" "}
            <Link href="/refund-policy">refund policy</Link>. If an event is cancelled, you get the ticket price back.
          </li>
          <li>
            You may give a ticket to someone else using the transfer option where the organizer allows it. Don&apos;t resell
            tickets for more than you paid, or buy tickets with automated tools.
          </li>
          <li>The organizer can refuse entry for reasons they show on the event page, such as the age limit.</li>
        </InfoList>
      </InfoSection>

      <InfoSection id="organizers" title="4. Selling tickets">
        <InfoList>
          <li>
            Describe your event truthfully, including the date, place, price and what each ticket includes, and hold it as
            described. We review events before they go on sale and may refuse or remove any event.
          </li>
          <li>
            We charge a commission on each paid ticket, shown when you set up your event, and you choose whether buyers pay
            it or you do. Free tickets have no commission.
          </li>
          <li>
            Sales are paid into your CronTicket wallet and become available to withdraw after a short settlement period.
            You must verify your identity before you can withdraw, and you can only withdraw to a bank account in a name
            you&apos;re entitled to use.
          </li>
          <li>
            If your event is cancelled, buyers get the ticket price back and we take it back from your wallet. If your wallet
            can&apos;t cover refunds or chargebacks on your events, you owe us the difference.
          </li>
          <li>
            Use buyers&apos; details only to run your event and to contact them about it, and handle them according to
            Nigerian data protection law.
          </li>
        </InfoList>
      </InfoSection>

      <InfoSection id="not-allowed" title="5. What isn't allowed">
        <InfoList>
          <li>Fake, misleading or illegal events, or events you have no right to sell tickets for.</li>
          <li>Fraud, including using stolen cards or someone else&apos;s account.</li>
          <li>Copying or forging tickets, or getting around the limits on how many tickets one person can buy.</li>
          <li>Trying to break into, overload or disrupt CronTicket.</li>
        </InfoList>
        <p>We may suspend or close accounts, cancel orders and hold payouts where we see any of these.</p>
      </InfoSection>

      <InfoSection id="liability" title="6. Our responsibility">
        <p>
          We work hard to keep CronTicket available and correct, but we can&apos;t promise it will never be interrupted. We
          aren&apos;t responsible for the events themselves or for what organizers do. As far as the law allows, if we are
          responsible for a loss, our liability is limited to the fees you paid to CronTicket on the order concerned.
          Nothing in these terms takes away rights you have under Nigerian consumer protection law.
        </p>
      </InfoSection>

      <InfoSection id="changes" title="7. Changes and the law that applies">
        <p>
          We may update these terms. We&apos;ll change the date at the top, and tell account holders about important changes
          before they apply. Orders are governed by the terms in force when they were made. These terms are governed by the
          laws of the Federal Republic of Nigeria.
        </p>
      </InfoSection>

      <InfoSection id="contact" title="8. Contact">
        <p>
          Questions about these terms: <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.
        </p>
      </InfoSection>
    </InfoPage>
  );
}

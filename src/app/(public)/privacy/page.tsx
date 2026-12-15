import type { Metadata } from "next";
import Link from "next/link";

import { InfoList, InfoPage, InfoSection } from "@/components/shared/info-page";
import { LEGAL_NAME, LEGAL_UPDATED, SUPPORT_EMAIL } from "@/lib/site";

export const metadata: Metadata = {
  title: "Privacy policy",
  description: "What personal data CronTicket collects, why, who it's shared with, how long it's kept, and your rights.",
  alternates: { canonical: "/privacy" },
};

export default function PrivacyPage() {
  return (
    <InfoPage
      title="Privacy policy"
      updated={LEGAL_UPDATED}
      intro={
        <p>
          {LEGAL_NAME} runs CronTicket and is responsible for the personal data it holds, under the Nigeria Data Protection
          Act 2023. This page explains what we collect, why, and what you can ask us to do with it.
        </p>
      }
    >
      <InfoSection id="collect" title="What we collect">
        <InfoList>
          <li>
            <strong>Your account:</strong> your name, email address, phone number if you add it, and your password, which is
            stored scrambled so no one can read it. If you sign in with Google, we receive your name, email and profile
            picture from Google.
          </li>
          <li>
            <strong>Your orders:</strong> the name, email and phone number you give at checkout, what you bought, and the
            names and emails of anyone you send tickets to.
          </li>
          <li>
            <strong>Payments:</strong> Paystack handles your card or bank details. We receive only the result, such as the
            amount and whether it was paid, never your full card number.
          </li>
          <li>
            <strong>Organizers:</strong> the government ID you send for verification, your bank account details for
            payouts, and your public profile.
          </li>
          <li>
            <strong>Security records:</strong> when you sign in, the IP address and browser used, and a record of important
            actions, so we can spot misuse and investigate problems.
          </li>
        </InfoList>
      </InfoSection>

      <InfoSection id="why" title="Why we use it">
        <InfoList>
          <li>To sell you tickets, let you in and give you refunds: this is our contract with you.</li>
          <li>To keep financial records, prevent fraud and answer lawful requests: the law requires it.</li>
          <li>To keep CronTicket secure and working well: our legitimate interest.</li>
          <li>
            To send you reminders about events you have tickets for and, if you agree, news about events. You can turn
            these off in your account settings.
          </li>
        </InfoList>
        <p>We don&apos;t sell your personal data, and we don&apos;t show advertising.</p>
      </InfoSection>

      <InfoSection id="share" title="Who we share it with">
        <InfoList>
          <li>
            <strong>The organizer of an event you buy tickets for:</strong> your name, email and phone number, and the names
            and emails on your tickets, so they can run the event and contact you about it.
          </li>
          <li>
            <strong>Companies that run parts of CronTicket for us,</strong> only for that purpose: Paystack (payments),
            Vercel (hosting), Supabase (database), Upstash (short-lived data such as ticket holds), Cloudinary (images and ID
            documents), Resend (email) and Google (if you sign in with Google).
          </li>
          <li>The authorities, where the law requires it.</li>
        </InfoList>
        <p>
          Some of these companies store data outside Nigeria, including in the European Union and the United States. We
          only use providers that protect it to the standard Nigerian law requires.
        </p>
      </InfoSection>

      <InfoSection id="keep" title="How long we keep it">
        <InfoList>
          <li>Your account: until you delete it.</li>
          <li>
            Orders, payments and payouts: six years, because tax and accounting law requires it. This includes the name and
            email on an order, even after you delete your account.
          </li>
          <li>Organizers&apos; ID documents: while the organizer account is open, and up to a year after it closes.</li>
          <li>Sign-in records: until the session ends. Records of important actions, such as payouts: six years.</li>
        </InfoList>
      </InfoSection>

      <InfoSection id="rights" title="Your rights">
        <p>Under the Nigeria Data Protection Act, you can ask us to:</p>
        <InfoList>
          <li>give you a copy of the personal data we hold about you;</li>
          <li>correct anything that&apos;s wrong (you can change your name and phone number yourself in your account);</li>
          <li>
            delete your data. Buyers can delete their account from its settings page; organizers can ask us. We keep what
            the law requires, as above;
          </li>
          <li>stop using your data for a purpose you object to, or withdraw consent you&apos;ve given.</li>
        </InfoList>
        <p>
          Email <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a> from the address on your account. We reply within 30
          days. If you&apos;re unhappy with our answer, you can complain to the Nigeria Data Protection Commission.
        </p>
      </InfoSection>

      <InfoSection id="cookies" title="Cookies">
        <p>
          We only use cookies that CronTicket needs to work: one keeps you signed in, and one holds your tickets while you
          check out. Your browser also remembers whether you chose the light or dark theme. We don&apos;t use advertising
          or tracking cookies.
        </p>
      </InfoSection>

      <InfoSection id="security" title="Keeping it safe">
        <p>
          Data is encrypted on its way to and from CronTicket. ID documents are stored privately and only the staff who
          review them can see them. Staff accounts have extra protections. If a breach puts your data at risk, we&apos;ll
          tell you and the regulator as the law requires.
        </p>
      </InfoSection>

      <InfoSection id="changes" title="Changes">
        <p>
          When we change this policy we update the date at the top, and tell account holders about important changes. See
          also our <Link href="/terms">terms of use</Link>.
        </p>
      </InfoSection>
    </InfoPage>
  );
}

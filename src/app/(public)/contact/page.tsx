import { MailIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { InfoPage, InfoSection } from "@/components/shared/info-page";
import { SUPPORT_EMAIL } from "@/lib/site";

export const metadata: Metadata = {
  title: "Contact us",
  description: "How to reach CronTicket about an order, an event, your account or a security problem.",
  alternates: { canonical: "/contact" },
};

export default function ContactPage() {
  return (
    <InfoPage
      title="Contact us"
      intro={
        <p>
          Many answers are already in <Link href="/help" className="font-medium text-primary hover:underline">Help and FAQs</Link>. If
          yours isn&apos;t, email us and we&apos;ll get back to you, usually within two working days.
        </p>
      }
    >
      <a
        href={`mailto:${SUPPORT_EMAIL}`}
        className="flex items-center gap-3 self-start rounded-xl bg-card p-4 font-semibold ring-1 ring-foreground/10 hover:ring-primary"
      >
        <MailIcon className="size-5 text-primary" aria-hidden />
        <span className="break-all">{SUPPORT_EMAIL}</span>
      </a>

      <InfoSection id="orders" title="About an order or ticket">
        <p>
          Include your order reference (it starts with CT-, and it&apos;s in your confirmation email and under My orders) and
          the email you bought with. Never send us your card details or password: we&apos;ll never ask for them.
        </p>
        <p>
          For a refund, open your order and choose &ldquo;Ask for a refund&rdquo;. See the <Link href="/refund-policy">refund policy</Link>{" "}
          for when one applies.
        </p>
      </InfoSection>

      <InfoSection id="event" title="About an event">
        <p>
          Questions about the event itself, such as the lineup, the venue or what to wear, are best asked of the organizer.
          Their name is on the event page. If you think an event is fake or misleading, email us with a link to it.
        </p>
      </InfoSection>

      <InfoSection id="privacy" title="About your data">
        <p>
          To see, correct or delete the personal data we hold about you, email us from the address on your account. Read
          more in our <Link href="/privacy">privacy policy</Link>.
        </p>
      </InfoSection>

      <InfoSection id="security" title="Security problems">
        <p>
          If you&apos;ve found a security weakness in CronTicket, email us with the details and please don&apos;t share it
          publicly until we&apos;ve fixed it.
        </p>
      </InfoSection>
    </InfoPage>
  );
}

import type { Metadata } from "next";

import { InfoPage, InfoSection } from "@/components/shared/info-page";
import { REFUND_POLICIES } from "@/features/checkout/refund-policy";

export const metadata: Metadata = {
  title: "Refund policy",
  description: "When tickets bought on CronTicket can be refunded, and what happens if an event is cancelled.",
  alternates: { canonical: "/refund-policy" },
};

export default function RefundPolicyPage() {
  return (
    <InfoPage
      title="Refund policy"
      intro={
        <p>
          Every event shows its refund policy on the event page and at checkout, before you pay. The policy shown when
          you bought your tickets is the one that applies to them, even if the organizer changes it later.
        </p>
      }
    >
      <InfoSection id="options" title="The two policies an organizer can choose">
        <ul className="flex flex-col gap-3">
          {Object.values(REFUND_POLICIES).map((policy) => (
            <li key={policy.title} className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
              <p className="font-semibold">{policy.title}</p>
              <p className="text-muted-foreground">{policy.detail}</p>
            </li>
          ))}
        </ul>
      </InfoSection>

      <InfoSection id="asking" title="How to ask">
        <p>
          Open your order from the link in your confirmation email and choose &ldquo;Ask for a refund&rdquo;. We email you
          when it&apos;s decided. A request can&apos;t be made once a ticket on the order has been used or given to someone
          else.
        </p>
      </InfoSection>

      <InfoSection id="cancelled" title="If an event is cancelled">
        <p>
          You get the ticket price back, whatever the event&apos;s policy, to the card or account you paid with. The
          service fee and payment processing fee aren&apos;t refunded.
        </p>
      </InfoSection>

      <InfoSection id="postponed" title="If an event is postponed">
        <p>Your tickets stay valid for the new date. The event&apos;s refund policy still applies.</p>
      </InfoSection>

      <InfoSection id="errors" title="Payment problems">
        <p>
          If you&apos;re charged twice for one order, or your payment arrives after the tickets have sold out, we refund
          the whole amount, fees included, automatically. You don&apos;t need to ask.
        </p>
      </InfoSection>

      <InfoSection id="timing" title="How long refunds take">
        <p>
          We start a refund as soon as it&apos;s approved. Banks usually take 5 to 10 working days to show it on your
          statement.
        </p>
      </InfoSection>
    </InfoPage>
  );
}

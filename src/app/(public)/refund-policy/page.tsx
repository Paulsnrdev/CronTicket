import type { Metadata } from "next";

import { REFUND_POLICIES } from "@/features/checkout/refund-policy";

export const metadata: Metadata = {
  title: "Refund policy",
  description: "When tickets bought on CronTicket can be refunded, and what happens if an event is cancelled.",
  alternates: { canonical: "/refund-policy" },
};

export default function RefundPolicyPage() {
  return (
    <article className="mx-auto flex w-full max-w-2xl flex-col gap-8 px-4 py-12 sm:px-6">
      <header className="flex flex-col gap-3">
        <h1 className="text-3xl font-extrabold sm:text-4xl">Refund policy</h1>
        <p className="text-lg text-muted-foreground">
          Every event shows its refund policy on the event page and at checkout, before you pay. The policy shown when
          you bought your tickets is the one that applies to them, even if the organizer changes it later.
        </p>
      </header>

      <section aria-labelledby="options-heading" className="flex flex-col gap-3">
        <h2 id="options-heading" className="text-xl font-bold">
          The two policies an organizer can choose
        </h2>
        <ul className="flex flex-col gap-3">
          {Object.values(REFUND_POLICIES).map((policy) => (
            <li key={policy.title} className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
              <p className="font-semibold">{policy.title}</p>
              <p className="text-muted-foreground">{policy.detail}</p>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="asking-heading" className="flex flex-col gap-2">
        <h2 id="asking-heading" className="text-xl font-bold">
          How to ask
        </h2>
        <p>
          Open your order from the link in your confirmation email and choose &ldquo;Ask for a refund&rdquo;. We email you
          when it&apos;s decided. A request can&apos;t be made once a ticket on the order has been used or given to someone
          else.
        </p>
      </section>

      <section aria-labelledby="cancelled-heading" className="flex flex-col gap-2">
        <h2 id="cancelled-heading" className="text-xl font-bold">
          If an event is cancelled
        </h2>
        <p>
          You get the ticket price back, whatever the event&apos;s policy, to the card or account you paid with. The
          service fee and payment processing fee aren&apos;t refunded.
        </p>
      </section>

      <section aria-labelledby="postponed-heading" className="flex flex-col gap-2">
        <h2 id="postponed-heading" className="text-xl font-bold">
          If an event is postponed
        </h2>
        <p>Your tickets stay valid for the new date. The event&apos;s refund policy still applies.</p>
      </section>

      <section aria-labelledby="errors-heading" className="flex flex-col gap-2">
        <h2 id="errors-heading" className="text-xl font-bold">
          Payment problems
        </h2>
        <p>
          If you&apos;re charged twice for one order, or your payment arrives after the tickets have sold out, we refund
          the whole amount, fees included, automatically. You don&apos;t need to ask.
        </p>
      </section>

      <section aria-labelledby="timing-heading" className="flex flex-col gap-2">
        <h2 id="timing-heading" className="text-xl font-bold">
          How long refunds take
        </h2>
        <p>
          We start a refund as soon as it&apos;s approved. Banks usually take 5 to 10 working days to show it on your
          statement.
        </p>
      </section>
    </article>
  );
}

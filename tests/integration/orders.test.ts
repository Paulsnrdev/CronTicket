import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import { bookingReservations, orders, payments, platformSettings, ticketTiers } from "@/db/schema";
import { DEFAULT_PAYSTACK_FEE } from "@/features/checkout/pricing";
import { startCheckout } from "@/features/checkout/service";
import { orderAccessKey } from "@/features/orders/access";
import { sendOrderConfirmation, type ConfirmationDeps } from "@/features/orders/confirmation";
import { getGuestOrder } from "@/features/orders/queries";
import { renderTicketsPdf } from "@/features/orders/ticket-pdf";
import { fulfilPayment } from "@/features/payments/fulfilment";
import { HOLD_MS } from "@/features/reservations/service";
import type { EmailMessage } from "@/lib/email/templates";

import { createEvent, createTier } from "../helpers/factories";
import { fakePaystack } from "../helpers/fake-paystack";
import { createTestDb, type TestDb } from "../helpers/test-db";

let db: TestDb;
const now = new Date();
const ORDER_SECRET = "s".repeat(32);
const TICKET_SECRET = "t".repeat(32);

beforeAll(async () => {
  ({ db } = await createTestDb());
  await db.insert(platformSettings).values([
    { key: "commission_rate_bps", value: 450 },
    { key: "commission_flat_minor", value: 10_000 },
    { key: "paystack_fee", value: DEFAULT_PAYSTACK_FEE },
  ]);
});

// A checkout of `quantity` tickets at `priceMinor`; paid through the fake Paystack unless `pay` is
// false. Free tickets are issued at checkout.
async function order({ priceMinor = 0, quantity = 2, pay = true } = {}) {
  const paystack = fakePaystack();
  const deps = { paystack, convertHold: async () => {}, orderPaid: () => {}, secret: ORDER_SECRET, appUrl: "https://cronticket.test" };
  const { event } = await createEvent(db);
  const tier = await createTier(db, event.id);
  await db.update(ticketTiers).set({ priceMinor }).where(eq(ticketTiers.id, tier.id));
  const [reservation] = await db
    .insert(bookingReservations)
    .values({ eventId: event.id, items: [{ tierId: tier.id, quantity }], expiresAt: new Date(now.getTime() + HOLD_MS) })
    .returning();
  await startCheckout(
    db,
    deps,
    { reservationId: reservation.id, buyerName: "Ada Obi", buyerEmail: "ada@example.com", buyerPhone: "+2348012345678", userId: null },
    now,
  );
  const [placed] = await db.select().from(orders).where(eq(orders.reservationId, reservation.id));
  if (priceMinor > 0 && pay) {
    const [payment] = await db.select().from(payments).where(eq(payments.orderId, placed.id));
    paystack.pay(payment.reference, payment.amountMinor);
    await fulfilPayment(db, deps, payment.reference, now);
  }
  return placed;
}

function mailer(failures = 0) {
  const sent: EmailMessage[] = [];
  let failuresLeft = failures;
  const deps: ConfirmationDeps = {
    send: async (message) => {
      if (failuresLeft-- > 0) throw new Error("Resend is down");
      sent.push(message);
    },
    renderPdf: renderTicketsPdf,
    appUrl: "https://cronticket.test",
    orderSecret: ORDER_SECRET,
    ticketSecret: TICKET_SECRET,
  };
  return { sent, deps };
}

describe("sendOrderConfirmation", () => {
  it("emails the tickets once, with the PDF and a working order link", async () => {
    const placed = await order({ priceMinor: 1_000_000, quantity: 2 });
    const { sent, deps } = mailer();

    await sendOrderConfirmation(db, deps, placed.id, now);
    await sendOrderConfirmation(db, deps, placed.id, now);

    expect(sent).toHaveLength(1);
    const [email] = sent;
    expect(email).toMatchObject({ to: "ada@example.com", subject: expect.stringMatching(/^Your tickets for /) });
    expect(email.text).toContain("2 × Regular");
    expect(email.text).toContain(`Order ${placed.reference}`);
    expect(email.text).toContain("No refunds");

    const pdf = email.attachments?.[0];
    expect(pdf?.filename).toBe(`CronTicket-${placed.reference}.pdf`);
    expect(pdf?.content.subarray(0, 5).toString()).toBe("%PDF-");

    const link = new URL(email.text.split("\n").at(-1) ?? "");
    expect(link.pathname).toBe(`/orders/${placed.reference}`);
    expect(await getGuestOrder(db, placed.reference, link.searchParams.get("key") ?? "")).toMatchObject({ id: placed.id });
    expect((await db.select().from(orders).where(eq(orders.id, placed.id)))[0].confirmationSentAt).toEqual(now);
  });

  it("tries again next time if sending fails", async () => {
    const placed = await order();
    const { sent, deps } = mailer(1);

    await sendOrderConfirmation(db, deps, placed.id, now);
    expect(sent).toHaveLength(0);
    expect((await db.select().from(orders).where(eq(orders.id, placed.id)))[0].confirmationSentAt).toBeNull();

    await sendOrderConfirmation(db, deps, placed.id, now);
    expect(sent).toHaveLength(1);
  });

  it("sends nothing for an order that isn't paid", async () => {
    const placed = await order({ priceMinor: 1_000_000, pay: false });
    const { sent, deps } = mailer();

    await sendOrderConfirmation(db, deps, placed.id, now);
    expect(sent).toHaveLength(0);
  });
});

describe("getGuestOrder", () => {
  it("opens the order only with its own key", async () => {
    const placed = await order({ quantity: 3 });
    const other = await order();

    const opened = await getGuestOrder(db, placed.reference, orderAccessKey(placed.reference, ORDER_SECRET));
    expect(opened?.tickets).toHaveLength(3);
    expect(opened?.tickets.every((ticket) => ticket.status === "valid")).toBe(true);

    expect(await getGuestOrder(db, placed.reference, orderAccessKey(other.reference, ORDER_SECRET))).toBeNull();
    expect(await getGuestOrder(db, placed.reference, orderAccessKey(placed.reference, "x".repeat(32)))).toBeNull();
    expect(await getGuestOrder(db, "CT-NOPE2345", orderAccessKey("CT-NOPE2345", ORDER_SECRET))).toBeNull();
  });
});

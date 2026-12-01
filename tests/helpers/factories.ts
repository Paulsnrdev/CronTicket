import { randomUUID } from "node:crypto";

import {
  bookingReservations,
  categories,
  events,
  orderItems,
  orders,
  organizerProfiles,
  ticketTiers,
  tickets,
  users,
} from "@/db/schema";

import type { TestDb } from "./test-db";

const unique = () => randomUUID().slice(0, 8);

export async function createUser(db: TestDb) {
  const [user] = await db
    .insert(users)
    .values({ name: "Ada Obi", email: `ada-${unique()}@example.com` })
    .returning();
  return user;
}

export async function createOrganizer(db: TestDb) {
  const user = await createUser(db);
  const [organizer] = await db
    .insert(organizerProfiles)
    .values({
      userId: user.id,
      slug: `lagos-live-${unique()}`,
      displayName: "Lagos Live",
      email: user.email,
      phone: "+2348012345678",
    })
    .returning();
  return organizer;
}

export async function createEvent(db: TestDb) {
  const organizer = await createOrganizer(db);
  const [category] = await db
    .insert(categories)
    .values({ slug: `music-${unique()}`, name: "Concerts and Music" })
    .returning();
  const startsAt = new Date("2027-03-14T19:00:00+01:00");
  const [event] = await db
    .insert(events)
    .values({
      organizerId: organizer.id,
      categoryId: category.id,
      slug: `afrobeats-night-${unique()}`,
      title: "Afrobeats Night Live",
      summary: "A night of live Afrobeats on the island.",
      description: "Full line-up announced soon.",
      startsAt,
      endsAt: new Date(startsAt.getTime() + 5 * 60 * 60 * 1000),
      format: "physical",
      venueName: "Eko Convention Centre",
      city: "Lagos",
      state: "Lagos",
    })
    .returning();
  return { event, organizer };
}

export async function createTier(db: TestDb, eventId: string, quantity = 100) {
  const [tier] = await db
    .insert(ticketTiers)
    .values({ eventId, name: "Regular", priceMinor: 1_000_000, quantity })
    .returning();
  return tier;
}

// A paid order with one ticket, as fulfilment would leave it.
export async function createTicket(db: TestDb) {
  const { event, organizer } = await createEvent(db);
  const tier = await createTier(db, event.id);
  const [reservation] = await db
    .insert(bookingReservations)
    .values({
      eventId: event.id,
      items: [{ tierId: tier.id, quantity: 1 }],
      expiresAt: new Date(Date.now() + 12 * 60 * 1000),
      status: "converted",
    })
    .returning();
  const [order] = await db
    .insert(orders)
    .values({
      reference: `CT-${unique().toUpperCase()}`,
      eventId: event.id,
      reservationId: reservation.id,
      buyerName: "Tunde Bakare",
      buyerEmail: "tunde@example.com",
      buyerPhone: "+2348098765432",
      currency: "NGN",
      subtotalMinor: 1_000_000,
      buyerFeeMinor: 65_000,
      totalMinor: 1_065_000,
      commissionRateBps: 500,
      status: "paid",
      accessKeyHash: "test-hash",
    })
    .returning();
  const [item] = await db
    .insert(orderItems)
    .values({
      orderId: order.id,
      tierId: tier.id,
      tierName: tier.name,
      unitPriceMinor: tier.priceMinor,
      ticketsPerUnit: 1,
      quantity: 1,
    })
    .returning();
  const [ticket] = await db
    .insert(tickets)
    .values({
      orderItemId: item.id,
      eventId: event.id,
      tierId: tier.id,
      seq: 1,
      code: unique().toUpperCase(),
      holderName: order.buyerName,
      holderEmail: order.buyerEmail,
    })
    .returning();
  return { ticket, order, item, event, organizer, tier };
}

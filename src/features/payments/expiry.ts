import { and, eq, gt, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import * as schema from "@/db/schema";
import { logger } from "@/lib/logger";

import { fulfilPayment, type FulfilmentDeps } from "./fulfilment";

const { bookingReservations, orders, payments, promoCodes } = schema;

type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

type ExpiryDeps = FulfilmentDeps & { releaseHold: (eventId: string, holdId: string) => Promise<void> };

// The "release-reservation" job, run when a hold's time is up. A payment may be in flight, so
// Paystack is asked about every open attempt first; only if none went through is the hold given
// up: the order expires, its attempts are marked abandoned, the promo use comes back and the
// stock goes back on sale. A payment that still completes later is handled by fulfilPayment.
export async function expireReservation(db: Db, deps: ExpiryDeps, reservationId: string, now: Date): Promise<void> {
  const [reservation] = await db.select().from(bookingReservations).where(eq(bookingReservations.id, reservationId));
  if (!reservation || reservation.status !== "active" || reservation.expiresAt > now) return;

  const [order] = await db.select().from(orders).where(eq(orders.reservationId, reservationId));
  if (order) {
    const open = await db
      .select({ reference: payments.reference })
      .from(payments)
      .where(and(eq(payments.orderId, order.id), eq(payments.status, "pending")));
    for (const { reference } of open) {
      // A failed lookup leaves the hold alone this time; QStash retries the job.
      if ((await fulfilPayment(db, deps, reference, now)) === "paid") return;
    }
  }

  const expired = await db.transaction(async (tx) => {
    // Same lock order as fulfilPayment (payments, then the order), so the two can't deadlock.
    if (order) {
      await tx
        .update(payments)
        .set({ status: "abandoned" })
        .where(and(eq(payments.orderId, order.id), eq(payments.status, "pending")));
      const [locked] = await tx.select().from(orders).where(eq(orders.id, order.id)).for("update");
      if (locked.status !== "pending") return false;
      await tx.update(orders).set({ status: "expired" }).where(eq(orders.id, order.id));
      if (locked.promoCodeId) {
        await tx
          .update(promoCodes)
          .set({ usedCount: sql`${promoCodes.usedCount} - 1` })
          .where(and(eq(promoCodes.id, locked.promoCodeId), gt(promoCodes.usedCount, 0)));
      }
    }
    const [released] = await tx
      .update(bookingReservations)
      .set({ status: "expired" })
      .where(and(eq(bookingReservations.id, reservationId), eq(bookingReservations.status, "active")))
      .returning({ id: bookingReservations.id });
    return Boolean(released);
  });

  if (expired) {
    await deps.releaseHold(reservation.eventId, reservationId).catch((error: unknown) =>
      logger.error("Couldn't release an expired hold in Redis", { reservationId, error: String(error) }),
    );
  }
}

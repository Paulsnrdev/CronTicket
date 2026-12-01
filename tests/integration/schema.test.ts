import { eq, sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import { checkIns, events, ledgerEntries, orders, ticketTiers } from "@/db/schema";

import { createEvent, createTicket, createTier, createUser } from "../helpers/factories";
import { createTestDb, expectDbError, type TestDb } from "../helpers/test-db";

let db: TestDb;

beforeAll(async () => {
  ({ db } = await createTestDb());
});

describe("database guards", () => {
  it("enables RLS on every public table", async () => {
    const result = await db.execute<{ tablename: string }>(
      sql`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND NOT rowsecurity`,
    );
    expect(result.rows).toEqual([]);
  });

  it("never lets a tier sell more than its quantity", async () => {
    const { event } = await createEvent(db);
    const tier = await createTier(db, event.id, 2);

    await expectDbError(
      db.update(ticketTiers).set({ soldCount: 3 }).where(eq(ticketTiers.id, tier.id)),
      /ticket_tiers_sold_within_quantity/,
    );
  });

  it("rejects an order whose total doesn't add up", async () => {
    const { order } = await createTicket(db);

    await expectDbError(
      db.update(orders).set({ totalMinor: 1 }).where(eq(orders.id, order.id)),
      /orders_total_matches/,
    );
  });

  it("admits a ticket only once", async () => {
    const { ticket, event } = await createTicket(db);
    const scanner = await createUser(db);
    const admission = {
      ticketId: ticket.id,
      eventId: event.id,
      scannedBy: scanner.id,
      method: "qr" as const,
      result: "admitted" as const,
    };

    await db.insert(checkIns).values(admission);
    await db.insert(checkIns).values({ ...admission, result: "already_used" });
    await expectDbError(db.insert(checkIns).values(admission), /check_ins_one_admission_idx/);
  });

  describe("ledger", () => {
    it("is append-only", async () => {
      const { order, organizer } = await createTicket(db);
      const [entry] = await db
        .insert(ledgerEntries)
        .values({
          organizerId: organizer.id,
          type: "sale",
          bucket: "pending",
          amountMinor: 1_000_000,
          currency: "NGN",
          orderId: order.id,
        })
        .returning();

      await expectDbError(
        db.update(ledgerEntries).set({ amountMinor: 1 }).where(eq(ledgerEntries.id, entry.id)),
        /append-only/,
      );
      await expectDbError(
        db.delete(ledgerEntries).where(eq(ledgerEntries.id, entry.id)),
        /append-only/,
      );
    });

    it("never posts the same movement twice", async () => {
      const { order, organizer } = await createTicket(db);
      const sale = {
        organizerId: organizer.id,
        type: "sale" as const,
        bucket: "pending" as const,
        amountMinor: 1_000_000,
        currency: "NGN",
        orderId: order.id,
      };

      await db.insert(ledgerEntries).values(sale);
      await expectDbError(
        db.insert(ledgerEntries).values(sale),
        /ledger_entries_idempotency_unique/,
      );
    });
  });

  it("indexes event text for full-text search", async () => {
    const { event } = await createEvent(db);

    const matches = await db
      .select({ id: events.id })
      .from(events)
      .where(sql`${events.search} @@ websearch_to_tsquery('english', 'afrobeats lagos')`);

    expect(matches.map((m) => m.id)).toContain(event.id);
  });
});

import { and, eq, isNull, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import * as schema from "@/db/schema";

const { orders, tickets, users } = schema;

type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

// Attaches orders bought as a guest, and the tickets still held under that email, to the account
// with the same email. Only once the account's email is verified: otherwise anyone could register
// with someone else's address and take their tickets. Safe to run on every sign-in.
export async function attachGuestPurchases(db: Db, userId: string): Promise<void> {
  const [user] = await db.select({ email: users.email, emailVerified: users.emailVerified }).from(users).where(eq(users.id, userId));
  if (!user?.emailVerified) return;

  // users.email is stored lowercase.
  await db.transaction(async (tx) => {
    await tx
      .update(orders)
      .set({ userId })
      .where(and(isNull(orders.userId), sql`lower(${orders.buyerEmail}) = ${user.email}`));
    await tx
      .update(tickets)
      .set({ ownerUserId: userId })
      .where(and(isNull(tickets.ownerUserId), sql`lower(${tickets.holderEmail}) = ${user.email}`));
  });
}

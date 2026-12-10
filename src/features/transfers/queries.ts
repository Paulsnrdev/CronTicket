import { aliasedTable, and, desc, eq, gt, or } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import * as schema from "@/db/schema";

const { events, orderItems, tickets, ticketTransfers, users } = schema;

type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

// The user's open transfer of this ticket, if one is waiting for the recipient.
export async function getOpenTransfer(db: Db, userId: string, ticketId: string, now: Date) {
  const [transfer] = await db
    .select({ id: ticketTransfers.id, toEmail: ticketTransfers.toEmail, expiresAt: ticketTransfers.expiresAt })
    .from(ticketTransfers)
    .where(
      and(
        eq(ticketTransfers.ticketId, ticketId),
        eq(ticketTransfers.fromUserId, userId),
        eq(ticketTransfers.status, "pending"),
        gt(ticketTransfers.expiresAt, now),
      ),
    );
  return transfer ?? null;
}

export type TransferHistoryItem = Awaited<ReturnType<typeof listTransferHistory>>[number];

// Every transfer the user sent or accepted, newest first. A pending one past its time is shown as
// expired, which is what it is even before anything marks it.
export async function listTransferHistory(db: Db, userId: string, now: Date) {
  const sender = aliasedTable(users, "sender");
  const rows = await db
    .select({
      id: ticketTransfers.id,
      status: ticketTransfers.status,
      fromUserId: ticketTransfers.fromUserId,
      toEmail: ticketTransfers.toEmail,
      senderName: sender.name,
      expiresAt: ticketTransfers.expiresAt,
      createdAt: ticketTransfers.createdAt,
      acceptedAt: ticketTransfers.acceptedAt,
      tierName: orderItems.tierName,
      event: { title: events.title, slug: events.slug, timezone: events.timezone },
    })
    .from(ticketTransfers)
    .innerJoin(tickets, eq(tickets.id, ticketTransfers.ticketId))
    .innerJoin(events, eq(events.id, tickets.eventId))
    .innerJoin(orderItems, eq(orderItems.id, tickets.orderItemId))
    .leftJoin(sender, eq(sender.id, ticketTransfers.fromUserId))
    .where(or(eq(ticketTransfers.fromUserId, userId), eq(ticketTransfers.toUserId, userId)))
    .orderBy(desc(ticketTransfers.createdAt));

  return rows.map(({ fromUserId, ...row }) => ({
    ...row,
    direction: fromUserId === userId ? ("sent" as const) : ("received" as const),
    status: row.status === "pending" && row.expiresAt <= now ? ("expired" as const) : row.status,
  }));
}

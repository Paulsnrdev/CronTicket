import { and, desc, eq, ilike, or, type SQL } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import * as schema from "@/db/schema";

import type { AuditArea } from "./schemas";

const { auditLogs, users } = schema;

type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

export const AUDIT_PER_PAGE = 50;

// Each area is a set of action prefixes ("payout." matches "payout.sent").
const AREA_PREFIXES: Record<Exclude<AuditArea, "all">, string[]> = {
  users: ["user.", "organizer."],
  events: ["event.", "event_staff.", "tickets."],
  money: ["payout.", "payout_account.", "order.", "refund.", "refund_request.", "payment."],
  settings: ["settings.", "category."],
};

const likeTerm = (text: string) => text.replace(/[\\%_]/g, (c) => `\\${c}`);

export type AuditFilters = { area: AuditArea; actor: string; target: string; page: number };

// Newest first. Filtered by area, by who did it (name or email) and by what it was done to.
export async function listAuditLog(db: Db, filters: AuditFilters) {
  const conditions: (SQL | undefined)[] = [];
  if (filters.area !== "all") conditions.push(or(...AREA_PREFIXES[filters.area].map((prefix) => ilike(auditLogs.action, `${likeTerm(prefix)}%`))));
  const actor = filters.actor.trim();
  if (actor) conditions.push(or(ilike(users.email, `%${likeTerm(actor)}%`), ilike(users.name, `%${likeTerm(actor)}%`)));
  if (filters.target) conditions.push(eq(auditLogs.targetId, filters.target));

  const rows = await db
    .select({
      id: auditLogs.id,
      action: auditLogs.action,
      targetType: auditLogs.targetType,
      targetId: auditLogs.targetId,
      metadata: auditLogs.metadata,
      createdAt: auditLogs.createdAt,
      actor: { id: users.id, name: users.name, email: users.email },
    })
    .from(auditLogs)
    .leftJoin(users, eq(users.id, auditLogs.actorId))
    .where(and(...conditions))
    .orderBy(desc(auditLogs.createdAt), desc(auditLogs.id))
    .limit(AUDIT_PER_PAGE + 1)
    .offset((filters.page - 1) * AUDIT_PER_PAGE);
  return { entries: rows.slice(0, AUDIT_PER_PAGE), more: rows.length > AUDIT_PER_PAGE };
}

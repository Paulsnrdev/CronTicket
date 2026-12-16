import { and, asc, count, desc, eq, inArray, max, ne } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import * as schema from "@/db/schema";
import { getFeeSettings } from "@/features/checkout/settings";
import { getSettlementDays } from "@/features/wallet/settlement";
import { AppError } from "@/lib/errors";
import { slugify } from "@/lib/slug";

import type { FeeSettingsValues } from "./schemas";

const { auditLogs, categories, events, platformSettings, users } = schema;

type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

const EDITABLE = ["commission_rate_bps", "commission_flat_minor", "settlement_days"] as const;

// What checkout and the release job use now (with their fallbacks), and who last changed it.
export async function getAdminSettings(db: Db) {
  const [fees, settlementDays, [last]] = await Promise.all([
    getFeeSettings(db),
    getSettlementDays(db),
    db
      .select({ updatedAt: platformSettings.updatedAt, name: users.name })
      .from(platformSettings)
      .leftJoin(users, eq(users.id, platformSettings.updatedBy))
      .where(inArray(platformSettings.key, [...EDITABLE]))
      .orderBy(desc(platformSettings.updatedAt))
      .limit(1),
  ]);
  return { commissionBps: fees.commissionBps, commissionFlatMinor: fees.commissionFlatMinor, settlementDays, lastChange: last ?? null };
}

// New checkouts use the new commission at once; existing orders keep theirs (orders store it).
// The settlement days also apply to sales still pending, since the release job reads them each run.
export async function updateFeeSettings(db: Db, actorId: string, input: FeeSettingsValues): Promise<void> {
  const before = await getAdminSettings(db);
  const values: Record<(typeof EDITABLE)[number], number> = {
    commission_rate_bps: input.commissionBps,
    commission_flat_minor: input.commissionFlatMinor,
    settlement_days: input.settlementDays,
  };
  await db.transaction(async (tx) => {
    for (const key of EDITABLE) {
      await tx
        .insert(platformSettings)
        .values({ key, value: values[key], updatedBy: actorId })
        .onConflictDoUpdate({ target: platformSettings.key, set: { value: values[key], updatedBy: actorId } });
    }
    await tx.insert(auditLogs).values({
      actorId,
      action: "settings.updated",
      targetType: "platform_settings",
      targetId: "fees",
      metadata: {
        before: { commissionBps: before.commissionBps, commissionFlatMinor: before.commissionFlatMinor, settlementDays: before.settlementDays },
        after: input,
      },
    });
  });
}

// Every category, hidden ones too, with how many events use it.
export async function listAllCategories(db: Db) {
  return db
    .select({ id: categories.id, slug: categories.slug, name: categories.name, isActive: categories.isActive, sortOrder: categories.sortOrder, events: count(events.id) })
    .from(categories)
    .leftJoin(events, eq(events.categoryId, categories.id))
    .groupBy(categories.id)
    .orderBy(asc(categories.sortOrder), asc(categories.name));
}

const nameTaken = async (db: Db, name: string, exceptId?: string) => {
  const [row] = await db
    .select({ id: categories.id })
    .from(categories)
    .where(and(eq(categories.slug, slugify(name)), exceptId ? ne(categories.id, exceptId) : undefined));
  return Boolean(row);
};

// New categories go to the end of the list. The slug is fixed from here on: it's in /events URLs.
export async function addCategory(db: Db, actorId: string, name: string): Promise<void> {
  const slug = slugify(name);
  if (!slug) throw new AppError("VALIDATION_ERROR", "Use letters or numbers in the name.", { name: ["Use letters or numbers in the name."] });
  if (await nameTaken(db, name)) throw new AppError("VALIDATION_ERROR", "That category already exists.", { name: ["That category already exists."] });
  const [{ last }] = await db.select({ last: max(categories.sortOrder) }).from(categories);
  const [category] = await db
    .insert(categories)
    .values({ slug, name, sortOrder: (last ?? -1) + 1 })
    .onConflictDoNothing()
    .returning({ id: categories.id });
  if (!category) throw new AppError("VALIDATION_ERROR", "That category already exists.", { name: ["That category already exists."] });
  await db.insert(auditLogs).values({ actorId, action: "category.added", targetType: "category", targetId: category.id, metadata: { name } });
}

// Renaming keeps the slug, so links to /events?category=… keep working.
export async function renameCategory(db: Db, actorId: string, categoryId: string, name: string): Promise<void> {
  if (await nameTaken(db, name, categoryId)) throw new AppError("VALIDATION_ERROR", "That category already exists.", { name: ["That category already exists."] });
  const [category] = await db.update(categories).set({ name }).where(eq(categories.id, categoryId)).returning({ id: categories.id });
  if (!category) throw new AppError("NOT_FOUND", "Category not found.");
  await db.insert(auditLogs).values({ actorId, action: "category.renamed", targetType: "category", targetId: categoryId, metadata: { name } });
}

// A hidden category leaves the search filters and can't be chosen for new events. Events already
// in it keep it, so nothing is ever deleted.
export async function setCategoryActive(db: Db, actorId: string, categoryId: string, isActive: boolean): Promise<void> {
  if (!isActive) {
    const [{ active }] = await db.select({ active: count() }).from(categories).where(and(eq(categories.isActive, true), ne(categories.id, categoryId)));
    if (active === 0) throw new AppError("CONFLICT", "Keep at least one category visible.");
  }
  const [category] = await db.update(categories).set({ isActive }).where(eq(categories.id, categoryId)).returning({ id: categories.id });
  if (!category) throw new AppError("NOT_FOUND", "Category not found.");
  await db.insert(auditLogs).values({ actorId, action: isActive ? "category.shown" : "category.hidden", targetType: "category", targetId: categoryId });
}

// Swaps a category with its neighbour in the list. The order is renumbered first, so ties from
// earlier data can't make a move do nothing.
export async function moveCategory(db: Db, actorId: string, categoryId: string, direction: "up" | "down"): Promise<void> {
  await db.transaction(async (tx) => {
    const list = await tx
      .select({ id: categories.id })
      .from(categories)
      .orderBy(asc(categories.sortOrder), asc(categories.name))
      .for("update");
    const from = list.findIndex((c) => c.id === categoryId);
    if (from === -1) throw new AppError("NOT_FOUND", "Category not found.");
    const to = direction === "up" ? from - 1 : from + 1;
    if (to < 0 || to >= list.length) return;
    [list[from], list[to]] = [list[to], list[from]];
    for (const [i, c] of list.entries()) await tx.update(categories).set({ sortOrder: i }).where(eq(categories.id, c.id));
    await tx.insert(auditLogs).values({ actorId, action: "category.moved", targetType: "category", targetId: categoryId, metadata: { direction } });
  });
}

// Featured events, for the settings page: the homepage shows the live, upcoming ones.
export async function listFeaturedEvents(db: Db) {
  return db
    .select({ id: events.id, title: events.title, status: events.status, startsAt: events.startsAt, endsAt: events.endsAt, timezone: events.timezone })
    .from(events)
    .where(eq(events.isFeatured, true))
    .orderBy(asc(events.startsAt));
}

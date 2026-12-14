import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import { auditLogs, categories, platformSettings } from "@/db/schema";
import { feeSettingsSchema } from "@/features/admin/schemas";
import { addCategory, getAdminSettings, listAllCategories, moveCategory, renameCategory, setCategoryActive, updateFeeSettings } from "@/features/admin/settings";
import { getFeeSettings } from "@/features/checkout/settings";
import { listEventCategories } from "@/features/events/queries";
import { getSettlementDays } from "@/features/wallet/settlement";
import { AppError } from "@/lib/errors";

import { createUser } from "../helpers/factories";
import { createTestDb, type TestDb } from "../helpers/test-db";

let db: TestDb;
let adminId: string;

beforeAll(async () => {
  ({ db } = await createTestDb());
  adminId = (await createUser(db)).id;
});

async function expectError(promise: Promise<unknown>, code: string) {
  const error = await promise.catch((caught: unknown) => caught);
  expect(error).toBeInstanceOf(AppError);
  expect((error as AppError).code).toBe(code);
}

describe("fee settings", () => {
  it("reads the form's percentage, naira and days, within the guard rails", () => {
    expect(feeSettingsSchema.parse({ commissionPercent: "4.5", commissionFlat: "100", settlementDays: "1" })).toEqual({
      commissionBps: 450,
      commissionFlatMinor: 10_000,
      settlementDays: 1,
    });
    const fields = (input: Record<string, string>) => {
      const result = feeSettingsSchema.safeParse({ commissionPercent: "4.5", commissionFlat: "100", settlementDays: "1", ...input });
      return result.success ? [] : result.error.issues.map((issue) => issue.path[0]);
    };
    expect(fields({ commissionPercent: "25" })).toEqual(["commissionPercent"]);
    expect(fields({ commissionPercent: "-1" })).toEqual(["commissionPercent"]);
    expect(fields({ commissionFlat: "10000.01" })).toEqual(["commissionFlat"]);
    expect(fields({ settlementDays: "0" })).toEqual(["settlementDays"]);
    expect(fields({ settlementDays: "11" })).toEqual(["settlementDays"]);
  });

  it("saves them for checkout and the release job, with the change audited", async () => {
    await db.insert(platformSettings).values({ key: "settlement_days", value: 1 });
    await updateFeeSettings(db, adminId, { commissionBps: 500, commissionFlatMinor: 5_000, settlementDays: 2 });

    expect(await getFeeSettings(db)).toMatchObject({ commissionBps: 500, commissionFlatMinor: 5_000 });
    expect(await getSettlementDays(db)).toBe(2);
    expect(await getAdminSettings(db)).toMatchObject({ commissionBps: 500, lastChange: { name: "Ada Obi" } });
    const [audit] = await db.select().from(auditLogs).where(eq(auditLogs.action, "settings.updated"));
    expect(audit.metadata).toEqual({
      // Before: the commission's defaults (no rows yet) and the stored settlement days.
      before: { commissionBps: 450, commissionFlatMinor: 10_000, settlementDays: 1 },
      after: { commissionBps: 500, commissionFlatMinor: 5_000, settlementDays: 2 },
    });
  });
});

describe("categories", () => {
  it("adds one at the end, refuses a duplicate, and renames it without changing its link", async () => {
    await addCategory(db, adminId, "Food & Drink");
    await expectError(addCategory(db, adminId, "food drink"), "VALIDATION_ERROR");
    await expectError(addCategory(db, adminId, "!!!"), "VALIDATION_ERROR");

    const list = await listAllCategories(db);
    const added = list.at(-1);
    expect(added).toMatchObject({ name: "Food & Drink", slug: "food-drink", isActive: true, events: 0 });

    await renameCategory(db, adminId, added!.id, "Food and Drinks");
    expect((await db.select().from(categories).where(eq(categories.id, added!.id)))[0]).toMatchObject({ name: "Food and Drinks", slug: "food-drink" });

    await addCategory(db, adminId, "Fashion");
    await expectError(renameCategory(db, adminId, added!.id, "Fashion"), "VALIDATION_ERROR");
  });

  it("hides one from the event form, but always keeps one visible", async () => {
    await addCategory(db, adminId, "Gaming");
    const gaming = (await listAllCategories(db)).find((c) => c.slug === "gaming")!;
    await setCategoryActive(db, adminId, gaming.id, false);
    expect((await listEventCategories(db)).map((c) => c.id)).not.toContain(gaming.id);
    await setCategoryActive(db, adminId, gaming.id, true);
    expect((await listEventCategories(db)).map((c) => c.id)).toContain(gaming.id);

    const visible = (await listAllCategories(db)).filter((c) => c.isActive);
    for (const category of visible.slice(1)) await setCategoryActive(db, adminId, category.id, false);
    await expectError(setCategoryActive(db, adminId, visible[0].id, false), "CONFLICT");
    for (const category of visible.slice(1)) await setCategoryActive(db, adminId, category.id, true);
  });

  it("moves one up or down a place, and not past either end", async () => {
    await addCategory(db, adminId, "Wellness");
    await addCategory(db, adminId, "Kids");
    const slugs = async () => (await listAllCategories(db)).map((c) => c.slug);
    const before = await slugs();
    expect(before.slice(-2)).toEqual(["wellness", "kids"]);

    const kids = (await listAllCategories(db)).at(-1)!;
    await moveCategory(db, adminId, kids.id, "up");
    expect((await slugs()).slice(-2)).toEqual(["kids", "wellness"]);
    await moveCategory(db, adminId, kids.id, "down");
    expect(await slugs()).toEqual(before);
    await moveCategory(db, adminId, kids.id, "down");
    expect(await slugs()).toEqual(before);

    const first = (await listAllCategories(db))[0];
    await moveCategory(db, adminId, first.id, "up");
    expect(await slugs()).toEqual(before);
  });
});

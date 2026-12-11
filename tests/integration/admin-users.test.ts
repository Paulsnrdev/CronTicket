import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import { auditLogs, sessions, users } from "@/db/schema";
import { getUserDetail, reactivateUser, searchUsers, setAdmin, suspendUser } from "@/features/admin/users";
import { AppError } from "@/lib/errors";
import type { Auth } from "@/server/auth";

import { createOrganizer } from "../helpers/factories";
import { createTestAuth, createVerifiedUser, signIn } from "../helpers/test-auth";
import { createTestDb, type TestDb } from "../helpers/test-db";

let db: TestDb;
let auth: Auth;
let admin: { id: string };
const PASSWORD = "correct-horse-battery";
let n = 0;
const email = () => `member-${++n}@example.com`;

beforeAll(async () => {
  ({ db } = await createTestDb());
  ({ auth } = createTestAuth(db));
  ({ user: admin } = await createVerifiedUser(auth, db, { email: "boss@example.com", role: "admin" }));
});

async function expectError(promise: Promise<unknown>, code: string) {
  const error = await promise.catch((caught: unknown) => caught);
  expect(error).toBeInstanceOf(AppError);
  expect((error as AppError).code).toBe(code);
}

const actions = async (userId: string) =>
  (await db.select({ action: auditLogs.action }).from(auditLogs).where(eq(auditLogs.targetId, userId))).map((a) => a.action);

describe("suspending an account", () => {
  it("signs them out everywhere and refuses their sign-ins until reactivated", async () => {
    const address = email();
    const { user } = await createVerifiedUser(auth, db, { email: address });
    expect(await db.select().from(sessions).where(eq(sessions.userId, user.id))).toHaveLength(1);

    await suspendUser(db, admin.id, user.id, "Chargeback fraud");
    expect(await db.select().from(sessions).where(eq(sessions.userId, user.id))).toEqual([]);
    const [suspended] = await db.select().from(users).where(eq(users.id, user.id));
    expect(suspended).toMatchObject({ banned: true, banReason: "Chargeback fraud" });
    await expect(signIn(auth, address, PASSWORD)).rejects.toThrow();

    await reactivateUser(db, admin.id, user.id);
    await expect(signIn(auth, address, PASSWORD)).resolves.toBeInstanceOf(Headers);
    expect(await actions(user.id)).toEqual(["user.suspended", "user.reactivated"]);
  });

  it("refuses to suspend yourself, an admin, or someone already suspended", async () => {
    await expectError(suspendUser(db, admin.id, admin.id, "Testing"), "CONFLICT");
    const { user: other } = await createVerifiedUser(auth, db, { email: email(), role: "admin" });
    await expectError(suspendUser(db, admin.id, other.id, "Testing"), "CONFLICT");

    const { user } = await createVerifiedUser(auth, db, { email: email() });
    await suspendUser(db, admin.id, user.id, "Spam");
    await expectError(suspendUser(db, admin.id, user.id, "Spam"), "CONFLICT");
    await expectError(reactivateUser(db, admin.id, admin.id), "CONFLICT");
  });
});

describe("admin access", () => {
  it("grants and removes admin, signing them out each time", async () => {
    const { user } = await createVerifiedUser(auth, db, { email: email() });

    await setAdmin(db, admin.id, user.id, true);
    const [promoted] = await db.select().from(users).where(eq(users.id, user.id));
    expect(promoted.role).toBe("admin");
    expect(await db.select().from(sessions).where(eq(sessions.userId, user.id))).toEqual([]);

    await setAdmin(db, admin.id, user.id, false);
    const [demoted] = await db.select().from(users).where(eq(users.id, user.id));
    expect(demoted.role).toBe("attendee");
    expect(await actions(user.id)).toEqual(["user.admin_granted", "user.admin_removed"]);
  });

  it("never removes the last admin, and leaves organizers and suspended accounts alone", async () => {
    // Everyone but one admin stops being an admin.
    await db.update(users).set({ role: "attendee" }).where(eq(users.role, "admin"));
    const { user: last } = await createVerifiedUser(auth, db, { email: email(), role: "admin" });
    const { user: other } = await createVerifiedUser(auth, db, { email: email(), role: "admin" });
    await setAdmin(db, last.id, other.id, false);
    await expectError(setAdmin(db, other.id, last.id, false), "CONFLICT");
    await expectError(setAdmin(db, last.id, last.id, false), "CONFLICT");

    const organizer = await createOrganizer(db);
    await db.update(users).set({ role: "organizer" }).where(eq(users.id, organizer.userId));
    await expectError(setAdmin(db, last.id, organizer.userId, true), "CONFLICT");

    const { user: banned } = await createVerifiedUser(auth, db, { email: email() });
    await suspendUser(db, last.id, banned.id, "Spam");
    await expectError(setAdmin(db, last.id, banned.id, true), "CONFLICT");
    await db.update(users).set({ role: "admin" }).where(eq(users.id, admin.id));
  });
});

describe("finding users", () => {
  it("searches names and emails, treats wildcards literally, and filters by role and suspension", async () => {
    const { user: promoter } = await createVerifiedUser(auth, db, { email: "zainab.events@example.com" });
    await db.update(users).set({ name: "100% Vibes Promotions" }).where(eq(users.id, promoter.id));
    await createVerifiedUser(auth, db, { email: "zainab-x@example.com" });

    const plain = await searchUsers(db, { q: "ZAINAB", role: null, suspended: false, page: 1 });
    expect(plain.users.map((u) => u.email).sort()).toEqual(["zainab-x@example.com", "zainab.events@example.com"]);
    // "%" is a character to find, not "anything": "100%" doesn't match every name starting "100".
    const literal = await searchUsers(db, { q: "100%", role: null, suspended: false, page: 1 });
    expect(literal.users.map((u) => u.email)).toEqual(["zainab.events@example.com"]);
    expect((await searchUsers(db, { q: "0% v", role: null, suspended: false, page: 1 })).users).toHaveLength(1);
    expect((await searchUsers(db, { q: "_", role: null, suspended: false, page: 1 })).users).toEqual([]);
    const admins = await searchUsers(db, { q: "", role: "admin", suspended: false, page: 1 });
    expect(admins.users.every((u) => u.role === "admin")).toBe(true);
    const suspended = await searchUsers(db, { q: "", role: null, suspended: true, page: 1 });
    expect(suspended.users.length).toBeGreaterThan(0);
    expect(suspended.users.every((u) => u.banned)).toBe(true);
  });

  it("shows a user's details and the history of admin actions on them", async () => {
    const { user } = await createVerifiedUser(auth, db, { email: email() });
    await suspendUser(db, admin.id, user.id, "Reported by organizer");
    const detail = await getUserDetail(db, user.id);
    expect(detail).toMatchObject({ profile: null, counts: { orders: 0, tickets: 0, sessions: 0, events: 0 } });
    expect(detail?.history).toMatchObject([{ action: "user.suspended", metadata: { reason: "Reported by organizer" } }]);
  });
});

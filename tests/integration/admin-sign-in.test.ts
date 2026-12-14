import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import { sessions } from "@/db/schema";
import { ADMIN_SESSION_SECONDS, type Auth } from "@/server/auth";

import { createTestAuth, createVerifiedUser } from "../helpers/test-auth";
import { createTestDb, type TestDb } from "../helpers/test-db";

let db: TestDb;
let auth: Auth;
let outbox: ReturnType<typeof createTestAuth>["outbox"];

beforeAll(async () => {
  ({ db } = await createTestDb());
  ({ auth, outbox } = createTestAuth(db));
});

const HOUR = 60 * 60 * 1000;
const sessionsOf = (userId: string) => db.select().from(sessions).where(eq(sessions.userId, userId));

describe("admin accounts", () => {
  it("get a session that ends 12 hours after a password sign-in; other accounts keep theirs", async () => {
    const before = Date.now();
    const { user: admin } = await createVerifiedUser(auth, db, { email: "admin-a@example.com", role: "admin" });
    const { user: buyer } = await createVerifiedUser(auth, db, { email: "buyer-a@example.com" });

    const [adminSession] = await sessionsOf(admin.id);
    expect(adminSession.expiresAt.getTime()).toBeGreaterThanOrEqual(before + ADMIN_SESSION_SECONDS * 1000);
    expect(adminSession.expiresAt.getTime()).toBeLessThanOrEqual(Date.now() + ADMIN_SESSION_SECONDS * 1000);
    const [buyerSession] = await sessionsOf(buyer.id);
    expect(buyerSession.expiresAt.getTime()).toBeGreaterThan(Date.now() + 6 * 24 * HOUR);
  });

  it("can't get a session any other way than the password", async () => {
    const { user: admin } = await createVerifiedUser(auth, db, { email: "admin-b@example.com", role: "admin" });
    const context = await auth.$context;
    // Outside the password sign-in: what Google, a verification link or anything else would do.
    await expect(context.internalAdapter.createSession(admin.id)).rejects.toThrow("Admin accounts sign in with their password.");
    expect(await sessionsOf(admin.id)).toHaveLength(1);
  });

  it("stops refreshing at 12 hours after sign-in", async () => {
    const { user: admin, headers } = await createVerifiedUser(auth, db, { email: "admin-c@example.com", role: "admin" });
    // A session from before the cap (or one that would be refreshed): signed in 13 hours ago,
    // still marked valid for days.
    await db
      .update(sessions)
      .set({ createdAt: new Date(Date.now() - 13 * HOUR), expiresAt: new Date(Date.now() + 5 * 24 * HOUR) })
      .where(eq(sessions.userId, admin.id));

    await auth.api.getSession({ headers });
    const [session] = await sessionsOf(admin.id);
    expect(session?.expiresAt.getTime() ?? 0).toBeLessThanOrEqual(Date.now());
    expect(await auth.api.getSession({ headers })).toBeNull();
  });

  it("are never sent a password reset email, and the answer looks the same", async () => {
    await createVerifiedUser(auth, db, { email: "admin-d@example.com", role: "admin" });
    await createVerifiedUser(auth, db, { email: "buyer-d@example.com" });
    const sent = outbox.length;

    const forAdmin = await auth.api.requestPasswordReset({ body: { email: "admin-d@example.com", redirectTo: "/reset-password" } });
    const forBuyer = await auth.api.requestPasswordReset({ body: { email: "buyer-d@example.com", redirectTo: "/reset-password" } });
    expect(forAdmin).toEqual(forBuyer);
    expect(outbox.slice(sent).map((m) => m.to)).toEqual(["buyer-d@example.com"]);
  });
});

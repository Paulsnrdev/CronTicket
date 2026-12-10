import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import { sessions, users } from "@/db/schema";
import { describeDevice, getAccountSettings, getSavedPhone } from "@/features/account/queries";
import { preferencesSchema, profileSchema } from "@/features/account/schemas";
import { updatePreferences, updateProfile } from "@/features/account/service";
import type { Auth } from "@/server/auth";

import { createUser } from "../helpers/factories";
import { createTestAuth, createVerifiedUser, signIn } from "../helpers/test-auth";
import { createTestDb, type TestDb } from "../helpers/test-db";

let db: TestDb;
let auth: Auth;
const now = new Date("2026-12-10T12:00:00Z");
const PASSWORD = "correct-horse-battery";

beforeAll(async () => {
  ({ db } = await createTestDb());
  ({ auth } = createTestAuth(db));
});

const userRow = async (id: string) => (await db.select().from(users).where(eq(users.id, id)))[0];

describe("profile", () => {
  it("saves the name and phone, and an empty phone clears it", async () => {
    const user = await createUser(db);

    await updateProfile(db, user.id, profileSchema.parse({ name: "  Chidi Okafor ", phone: "+234 803 123 4567" }));
    expect(await userRow(user.id)).toMatchObject({ name: "Chidi Okafor", phone: "+234 803 123 4567" });
    expect(await getSavedPhone(db, user.id)).toBe("+234 803 123 4567");

    await updateProfile(db, user.id, profileSchema.parse({ name: "Chidi Okafor", phone: "" }));
    expect((await userRow(user.id)).phone).toBeNull();
  });

  it("rejects a short name and a phone that isn't a number", () => {
    const result = profileSchema.safeParse({ name: "C", phone: "call me" });
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path[0]).sort()).toEqual(["name", "phone"]);
  });

  it("changes only the signed-in user's row", async () => {
    const user = await createUser(db);
    const other = await createUser(db);

    await updateProfile(db, user.id, { name: "Someone Else", phone: null });

    expect((await userRow(other.id)).name).toBe("Ada Obi");
  });
});

describe("notification preferences", () => {
  it("saves each switch", async () => {
    const user = await createUser(db);
    expect((await userRow(user.id)).notificationPrefs).toEqual({ email: { marketing: false, reminders: true }, inApp: true });

    await updatePreferences(db, user.id, preferencesSchema.parse({ reminders: false, marketing: true, inApp: false }));

    expect((await userRow(user.id)).notificationPrefs).toEqual({ email: { marketing: true, reminders: false }, inApp: false });
  });
});

describe("account settings", () => {
  it("lists only this user's live sessions and knows whether they have a password", async () => {
    const { user } = await createVerifiedUser(auth, db, { email: "settings@example.com" });
    const googleOnly = await createUser(db);
    await signIn(auth, "settings@example.com", PASSWORD);
    // An expired session isn't a signed-in device any more.
    const [expired] = await db
      .insert(sessions)
      .values({ userId: user.id, token: "expired-token", expiresAt: new Date(now.getTime() - 1000) })
      .returning();

    const settings = await getAccountSettings(db, user.id, now);

    expect(settings).toMatchObject({ email: "settings@example.com", hasPassword: true });
    expect(settings.devices).toHaveLength(2);
    expect(settings.devices.map((device) => device.id)).not.toContain(expired.id);
    expect((await getAccountSettings(db, googleOnly.id, now)).hasPassword).toBe(false);
  });

  it("signs out other devices on a password change and when asked", async () => {
    const { headers } = await createVerifiedUser(auth, db, { email: "careful@example.com" });
    const otherDevice = await signIn(auth, "careful@example.com", PASSWORD);

    const changed = await auth.api.changePassword({
      body: { currentPassword: PASSWORD, newPassword: "a-much-better-password", revokeOtherSessions: true },
      headers,
      returnHeaders: true,
    });

    expect(await auth.api.getSession({ headers: otherDevice })).toBeNull();
    // The device that made the change gets a fresh session cookie.
    expect(changed.headers.getSetCookie().length).toBeGreaterThan(0);

    const laptop = await signIn(auth, "careful@example.com", "a-much-better-password");
    const phone = await signIn(auth, "careful@example.com", "a-much-better-password");
    await auth.api.revokeOtherSessions({ headers: laptop });

    expect(await auth.api.getSession({ headers: phone })).toBeNull();
    expect(await auth.api.getSession({ headers: laptop })).not.toBeNull();
  });

  it("refuses a password change with the wrong current password", async () => {
    const { headers } = await createVerifiedUser(auth, db, { email: "guess@example.com" });

    const code = await auth.api
      .changePassword({ body: { currentPassword: "not-my-password", newPassword: "whatever-1234" }, headers })
      .then(
        () => null,
        (error: { body?: { code?: string } }) => error.body?.code,
      );

    expect(code).toBe("INVALID_PASSWORD");
  });
});

describe("describeDevice", () => {
  it.each([
    ["Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36", "Chrome on Windows"],
    ["Mozilla/5.0 (Linux; Android 14; SM-A145F) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0 Mobile Safari/537.36", "Samsung Internet on Android"],
    ["Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1", "Safari on iOS"],
    ["Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 Edg/131.0", "Edge on Windows"],
    ["curl/8.4.0", "A browser"],
    [null, "Unknown device"],
  ])("%s → %s", (userAgent, expected) => {
    expect(describeDevice(userAgent)).toBe(expected);
  });
});

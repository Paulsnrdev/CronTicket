import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import { users } from "@/db/schema";
import type { Auth } from "@/server/auth";

import { createTestAuth, createVerifiedUser, lastLink, signIn } from "../helpers/test-auth";
import { createTestDb, type TestDb } from "../helpers/test-db";

let db: TestDb;
let auth: Auth;
let outbox: ReturnType<typeof createTestAuth>["outbox"];

beforeAll(async () => {
  ({ db } = await createTestDb());
  ({ auth, outbox } = createTestAuth(db));
});

const PASSWORD = "correct-horse-battery";

async function errorCode(promise: Promise<unknown>): Promise<string | undefined> {
  try {
    await promise;
  } catch (error) {
    return (error as { body?: { code?: string } }).body?.code;
  }
  return undefined;
}

describe("sign-up", () => {
  it("creates an unverified attendee with a lowercased email and sends a confirmation link", async () => {
    const result = await auth.api.signUpEmail({
      body: { name: "Ngozi Okafor", email: "Ngozi@Example.com", password: PASSWORD },
    });

    const [user] = await db.select().from(users).where(eq(users.email, "ngozi@example.com"));
    expect(user).toMatchObject({ role: "attendee", emailVerified: false, banned: false });
    // No session until the email is confirmed.
    expect(result.token).toBeNull();
    expect(lastLink(outbox, "ngozi@example.com").pathname).toBe("/api/auth/verify-email");
  });

  it("answers a duplicate sign-up like a new one, and emails the owner instead", async () => {
    const body = { name: "Someone Else", email: "taken@example.com", password: PASSWORD };
    const first = await auth.api.signUpEmail({ body });
    const second = await auth.api.signUpEmail({ body });

    expect(Object.keys(second).sort()).toEqual(Object.keys(first).sort());
    expect(await db.select().from(users).where(eq(users.email, "taken@example.com"))).toHaveLength(1);
    expect(outbox.findLast((m) => m.to === "taken@example.com")?.subject).toBe(
      "You already have a CronTicket account",
    );
  });

  it("verifies the email from the emailed link", async () => {
    await auth.api.signUpEmail({ body: { name: "Bola", email: "bola@example.com", password: PASSWORD } });
    const token = lastLink(outbox, "bola@example.com").searchParams.get("token") ?? "";

    await auth.api.verifyEmail({ query: { token } });

    const [user] = await db.select().from(users).where(eq(users.email, "bola@example.com"));
    expect(user.emailVerified).toBe(true);
  });

  it("rejects a password shorter than 8 characters", async () => {
    const code = await errorCode(
      auth.api.signUpEmail({ body: { name: "Short", email: "short@example.com", password: "1234567" } }),
    );
    expect(code).toBe("PASSWORD_TOO_SHORT");
  });
});

describe("sign-in", () => {
  it("gives the same error for a wrong password and an unknown email", async () => {
    await createVerifiedUser(auth, db, { email: "emeka@example.com" });

    const wrongPassword = await errorCode(
      auth.api.signInEmail({ body: { email: "emeka@example.com", password: "wrong-password" } }),
    );
    const unknownEmail = await errorCode(
      auth.api.signInEmail({ body: { email: "nobody@example.com", password: "wrong-password" } }),
    );

    expect(wrongPassword).toBe("INVALID_EMAIL_OR_PASSWORD");
    expect(unknownEmail).toBe(wrongPassword);
  });

  it("returns a session for the right password", async () => {
    const { headers } = await createVerifiedUser(auth, db, { email: "amaka@example.com" });

    const session = await auth.api.getSession({ headers });
    expect(session?.user.email).toBe("amaka@example.com");
  });
});

describe("session revocation", () => {
  it("ends every session when an admin bans the user, and blocks sign-in", async () => {
    const admin = await createVerifiedUser(auth, db, { email: "admin1@example.com", role: "admin" });
    const target = await createVerifiedUser(auth, db, { email: "spammer@example.com" });

    await auth.api.banUser({ body: { userId: target.user.id }, headers: admin.headers });

    expect(await auth.api.getSession({ headers: target.headers })).toBeNull();
    expect(
      await errorCode(auth.api.signInEmail({ body: { email: "spammer@example.com", password: PASSWORD } })),
    ).toBe("BANNED_USER");
  });

  it("doesn't let a non-admin ban anyone", async () => {
    const attendee = await createVerifiedUser(auth, db, { email: "curious@example.com" });
    const other = await createVerifiedUser(auth, db, { email: "victim@example.com" });

    const code = await errorCode(
      auth.api.banUser({ body: { userId: other.user.id }, headers: attendee.headers }),
    );

    expect(code).toBeDefined();
    expect(await auth.api.getSession({ headers: other.headers })).not.toBeNull();
  });

  it("ends existing sessions when the password is reset", async () => {
    const { headers } = await createVerifiedUser(auth, db, { email: "forgetful@example.com" });

    await auth.api.requestPasswordReset({
      body: { email: "forgetful@example.com", redirectTo: "/reset-password" },
    });
    const token = lastLink(outbox, "forgetful@example.com").pathname.split("/").pop() ?? "";
    await auth.api.resetPassword({ body: { newPassword: "a-brand-new-password", token } });

    expect(await auth.api.getSession({ headers })).toBeNull();
    await expect(signIn(auth, "forgetful@example.com", "a-brand-new-password")).resolves.toBeInstanceOf(
      Headers,
    );
  });
});

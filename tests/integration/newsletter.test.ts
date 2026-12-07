import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import { newsletterSubscribers } from "@/db/schema";
import { confirmSubscription, confirmToken, subscribe } from "@/features/newsletter/service";
import type { EmailMessage } from "@/lib/email/templates";

import { createTestDb, type TestDb } from "../helpers/test-db";

let db: TestDb;
const secret = "test-secret-that-is-at-least-32-characters";
const sent: EmailMessage[] = [];
const deps = {
  secret,
  appUrl: "https://cronticket.test",
  sendEmail: async (message: EmailMessage) => void sent.push(message),
};

beforeAll(async () => {
  ({ db } = await createTestDb());
});

const subscriber = async (email: string) =>
  (await db.select().from(newsletterSubscribers).where(eq(newsletterSubscribers.email, email)))[0];

describe("newsletter double opt-in", () => {
  it("stores the email unconfirmed and sends a confirmation link", async () => {
    await subscribe(db, " Ada@Example.com ", deps);

    expect((await subscriber("ada@example.com"))?.confirmedAt).toBeNull();
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe("ada@example.com");
    expect(sent[0].text).toContain(`token=${confirmToken("ada@example.com", secret)}`);
  });

  it("confirms with the emailed token, and the link can be clicked twice", async () => {
    const token = confirmToken("ada@example.com", secret);
    expect(await confirmSubscription(db, "ada@example.com", token, secret)).toBe(true);
    const confirmedAt = (await subscriber("ada@example.com"))?.confirmedAt;
    expect(confirmedAt).toBeInstanceOf(Date);

    expect(await confirmSubscription(db, "ada@example.com", token, secret)).toBe(true);
    expect((await subscriber("ada@example.com"))?.confirmedAt).toEqual(confirmedAt);
  });

  it("rejects a token made for another email or with another secret", async () => {
    await subscribe(db, "bola@example.com", deps);
    expect(await confirmSubscription(db, "bola@example.com", confirmToken("ada@example.com", secret), secret)).toBe(false);
    expect(await confirmSubscription(db, "bola@example.com", confirmToken("bola@example.com", "other-secret"), secret)).toBe(false);
    expect((await subscriber("bola@example.com"))?.confirmedAt).toBeNull();
  });

  it("sends nothing to an address that is already confirmed", async () => {
    const before = sent.length;
    await subscribe(db, "ada@example.com", deps);
    expect(sent).toHaveLength(before);
  });
});

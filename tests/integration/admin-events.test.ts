import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import { auditLogs, events } from "@/db/schema";
import { decideEvent, listAdminEvents, setFeatured } from "@/features/admin/events";
import { submitEventForReview } from "@/features/events/service";
import type { EmailMessage } from "@/lib/email/templates";
import { AppError } from "@/lib/errors";

import { createEvent, createTier, createUser } from "../helpers/factories";
import { createTestDb, type TestDb } from "../helpers/test-db";

let db: TestDb;
let adminId: string;
// The factory's events start on 14 March 2027.
const now = new Date("2026-12-11T10:00:00Z");

beforeAll(async () => {
  ({ db } = await createTestDb());
  adminId = (await createUser(db)).id;
});

const mailbox = () => {
  const sent: EmailMessage[] = [];
  return { sent, deps: { send: async (message: EmailMessage) => void sent.push(message), appUrl: "https://cronticket.test" } };
};

async function submitted() {
  const { event, organizer } = await createEvent(db);
  await createTier(db, event.id);
  await submitEventForReview(db, organizer.userId, organizer.id, event.id, now);
  return { event, organizer };
}

const row = async (id: string) => (await db.select().from(events).where(eq(events.id, id)))[0];

async function expectError(promise: Promise<unknown>, code: string) {
  const error = await promise.catch((caught: unknown) => caught);
  expect(error).toBeInstanceOf(AppError);
  expect((error as AppError).code).toBe(code);
}

describe("reviewing an event", () => {
  it("approves it: live, published now, the organizer emailed, audited, and only once", async () => {
    const { event, organizer } = await submitted();
    const mail = mailbox();

    expect(await decideEvent(db, mail.deps, adminId, event.id, { action: "approve" }, now)).toEqual({ slug: event.slug, organizerSlug: organizer.slug });
    expect(await row(event.id)).toMatchObject({ status: "published", publishedAt: now, reviewNote: null });
    expect(mail.sent).toMatchObject([{ to: organizer.email, subject: `${event.title} is live` }]);
    expect(mail.sent[0].text).toContain(`/organizer/events/${event.id}`);

    await expectError(decideEvent(db, mail.deps, adminId, event.id, { action: "approve" }, now), "CONFLICT");
    const audit = await db.select().from(auditLogs).where(and(eq(auditLogs.targetId, event.id), eq(auditLogs.action, "event.approved")));
    expect(audit).toMatchObject([{ actorId: adminId }]);
  });

  it("rejects it with a note the organizer sees, which clears once a resubmission is approved", async () => {
    const { event, organizer } = await submitted();
    const mail = mailbox();
    const reason = "The venue address is missing a street. Add it and resubmit.";

    await decideEvent(db, mail.deps, adminId, event.id, { action: "reject", reason }, now);
    expect(await row(event.id)).toMatchObject({ status: "rejected", reviewNote: reason });
    expect(mail.sent[0].subject).toBe(`${event.title} needs changes`);
    expect(mail.sent[0].text).toContain(reason);

    await submitEventForReview(db, organizer.userId, organizer.id, event.id, now);
    await decideEvent(db, mail.deps, adminId, event.id, { action: "approve" }, now);
    expect(await row(event.id)).toMatchObject({ status: "published", reviewNote: null });
  });

  it("won't approve an event whose date has passed, or decide on one that isn't waiting", async () => {
    const { event } = await submitted();
    await expectError(decideEvent(db, mailbox().deps, adminId, event.id, { action: "approve" }, new Date("2027-04-01T00:00:00Z")), "CONFLICT");

    const { event: draft } = await createEvent(db);
    await expectError(decideEvent(db, mailbox().deps, adminId, draft.id, { action: "approve" }, now), "CONFLICT");
    await expectError(decideEvent(db, mailbox().deps, adminId, draft.id, { action: "suspend", reason: "Not live, can't suspend." }, now), "CONFLICT");
    await expectError(decideEvent(db, mailbox().deps, adminId, "00000000-0000-4000-8000-000000000000", { action: "approve" }, now), "NOT_FOUND");
  });

  it("keeps the decision when the email fails", async () => {
    const { event } = await submitted();
    const failing = { send: async () => Promise.reject(new Error("Resend is down")), appUrl: "https://cronticket.test" };
    await decideEvent(db, failing, adminId, event.id, { action: "approve" }, now);
    expect((await row(event.id)).status).toBe("published");
  });
});

describe("live events", () => {
  it("suspends and reinstates, unfeaturing on suspension and keeping the first publish date", async () => {
    const { event } = await submitted();
    await decideEvent(db, mailbox().deps, adminId, event.id, { action: "approve" }, now);
    await setFeatured(db, adminId, event.id, true);
    expect((await row(event.id)).isFeatured).toBe(true);

    const later = new Date(now.getTime() + 86_400_000);
    const mail = mailbox();
    await decideEvent(db, mail.deps, adminId, event.id, { action: "suspend", reason: "Reported as a fake event; checking." }, later);
    expect(await row(event.id)).toMatchObject({ status: "suspended", isFeatured: false, reviewNote: "Reported as a fake event; checking." });
    expect(mail.sent[0].subject).toBe(`${event.title} has been suspended`);

    await decideEvent(db, mail.deps, adminId, event.id, { action: "reinstate" }, later);
    expect(await row(event.id)).toMatchObject({ status: "published", publishedAt: now, reviewNote: null });
  });

  it("features only live events", async () => {
    const { event } = await submitted();
    await expectError(setFeatured(db, adminId, event.id, true), "CONFLICT");
    // Unfeaturing works whatever the status.
    await setFeatured(db, adminId, event.id, false);
  });

  it("lists the review queue oldest first", async () => {
    const queue = await listAdminEvents(db, { q: "", status: "pending_review", page: 1 });
    expect(queue.events.every((e) => e.status === "pending_review")).toBe(true);
    const times = queue.events.map((e) => e.updatedAt.getTime());
    expect(times).toEqual([...times].sort((a, b) => a - b));
  });
});

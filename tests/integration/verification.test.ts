import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import { auditLogs, notifications, organizerProfiles, organizerVerifications } from "@/db/schema";
import { decideVerification, findDocument, listPendingVerifications } from "@/features/admin/verifications";
import { latestVerification, startDocumentUpload, submitVerification, type VerificationDeps } from "@/features/organizers/verification";
import { signParams, type PrivateFile } from "@/lib/cloudinary";
import type { EmailMessage } from "@/lib/email/templates";
import { AppError } from "@/lib/errors";

import { createOrganizer, createUser } from "../helpers/factories";
import { createTestDb, type TestDb } from "../helpers/test-db";

let db: TestDb;
let adminId: string;
const config = { cloudName: "cronticket-test", apiKey: "123456789012345", apiSecret: "test-secret-value" };
const now = new Date("2027-03-01T10:00:00Z");

beforeAll(async () => {
  ({ db } = await createTestDb());
  adminId = (await createUser(db)).id;
});

async function expectError(promise: Promise<unknown>, code: string) {
  const error = await promise.catch((caught: unknown) => caught);
  expect(error).toBeInstanceOf(AppError);
  expect((error as AppError).code).toBe(code);
}

// Stands in for Cloudinary: only files "uploaded" through it exist.
function cloud() {
  const files = new Map<string, PrivateFile>();
  const deps: VerificationDeps = { findFile: async (publicId) => files.get(publicId) ?? null };
  return { files, deps };
}

const mailbox = () => {
  const sent: EmailMessage[] = [];
  return { sent, deps: { send: async (message: EmailMessage) => void sent.push(message), appUrl: "https://cronticket.test" } };
};

const as = (organizer: { id: string; userId: string }) => ({ userId: organizer.userId, organizerId: organizer.id });
const profile = async (id: string) => (await db.select().from(organizerProfiles).where(eq(organizerProfiles.id, id)))[0];

async function uploadDocument(files: Map<string, PrivateFile>, organizerId: string, kind: "government_id" | "cac_certificate", file: PrivateFile = { format: "jpg", pages: 1 }) {
  const signed = await startDocumentUpload(db, config, organizerId, kind, now);
  files.set(signed.fields.public_id, file);
  return { kind, publicId: signed.fields.public_id };
}

describe("sending documents", () => {
  it("signs a private upload under the organizer's own path", async () => {
    const organizer = await createOrganizer(db);
    const { api_key, signature, ...fields } = (await startDocumentUpload(db, config, organizer.id, "government_id", now)).fields;
    expect(fields.public_id).toMatch(new RegExp(`^cronticket/verifications/${organizer.id}/government_id-[a-f0-9]{16}$`));
    expect(fields).toMatchObject({ type: "authenticated", overwrite: "false", allowed_formats: "jpg,jpeg,png,webp,pdf" });
    expect(api_key).toBe(config.apiKey);
    expect(signature).toBe(signParams(fields, config.apiSecret));
  });

  it("records the documents with what Cloudinary reports, and marks the profile pending", async () => {
    const organizer = await createOrganizer(db);
    const { files, deps } = cloud();
    const id = await uploadDocument(files, organizer.id, "government_id");
    const cac = await uploadDocument(files, organizer.id, "cac_certificate", { format: "pdf", pages: 2 });

    await submitVerification(db, deps, as(organizer), [id, cac]);
    expect((await profile(organizer.id)).verificationStatus).toBe("pending");
    const [row] = await db.select().from(organizerVerifications).where(eq(organizerVerifications.organizerId, organizer.id));
    expect(row).toMatchObject({ status: "pending", documents: [{ ...id, format: "jpg", pages: 1 }, { ...cac, format: "pdf", pages: 2 }] });
    const [entry] = await db.select().from(auditLogs).where(eq(auditLogs.targetId, organizer.id));
    expect(entry).toMatchObject({ action: "organizer.verification_submitted", actorId: organizer.userId, metadata: { verificationId: row.id, kinds: ["government_id", "cac_certificate"] } });

    // Nothing more can be sent while it's being reviewed.
    await expectError(startDocumentUpload(db, config, organizer.id, "government_id", now), "CONFLICT");
    await expectError(submitVerification(db, deps, as(organizer), [id]), "CONFLICT");
  });

  it("refuses another organizer's file, a file that was never uploaded, and an unexpected format", async () => {
    const organizer = await createOrganizer(db);
    const other = await createOrganizer(db);
    const { files, deps } = cloud();
    const theirs = await uploadDocument(files, other.id, "government_id");
    await expectError(submitVerification(db, deps, as(organizer), [theirs]), "VALIDATION_ERROR");

    const missing = { kind: "government_id" as const, publicId: `cronticket/verifications/${organizer.id}/government_id-0123456789abcdef` };
    await expectError(submitVerification(db, deps, as(organizer), [missing]), "VALIDATION_ERROR");

    const gif = await uploadDocument(files, organizer.id, "government_id", { format: "gif", pages: 1 });
    await expectError(submitVerification(db, deps, as(organizer), [gif]), "VALIDATION_ERROR");

    // Filed under the wrong kind.
    const cac = await uploadDocument(files, organizer.id, "cac_certificate");
    await expectError(submitVerification(db, deps, as(organizer), [{ kind: "government_id", publicId: cac.publicId }]), "VALIDATION_ERROR");
    expect((await profile(organizer.id)).verificationStatus).toBe("unverified");
  });

  it("says so when Cloudinary can't be reached", async () => {
    const organizer = await createOrganizer(db);
    const { files } = cloud();
    const id = await uploadDocument(files, organizer.id, "government_id");
    await expectError(submitVerification(db, { findFile: async () => Promise.reject(new Error("timeout")) }, as(organizer), [id]), "UPSTREAM");
  });
});

describe("reviewing", () => {
  async function pending(file: PrivateFile = { format: "pdf", pages: 3 }) {
    const organizer = await createOrganizer(db);
    const { files, deps } = cloud();
    await submitVerification(db, deps, as(organizer), [await uploadDocument(files, organizer.id, "government_id", file)]);
    const [row] = await db.select().from(organizerVerifications).where(eq(organizerVerifications.organizerId, organizer.id));
    return { organizer, verificationId: row.id, files, deps };
  }

  it("lists waiting submissions and serves only pages that exist", async () => {
    const { organizer, verificationId } = await pending();
    const queue = await listPendingVerifications(db);
    expect(queue).toContainEqual(expect.objectContaining({ id: verificationId, organizer: expect.objectContaining({ id: organizer.id }), events: null }));

    expect(await findDocument(db, verificationId, 0, 3)).toMatchObject({ format: "pdf", pages: 3 });
    expect(await findDocument(db, verificationId, 0, 4)).toBeNull();
    expect(await findDocument(db, verificationId, 1, 1)).toBeNull();
    expect(await findDocument(db, verificationId, 0, 0)).toBeNull();
  });

  it("approves: the profile is verified, audited, and the organizer is told", async () => {
    const { organizer, verificationId } = await pending();
    const mail = mailbox();
    expect(await decideVerification(db, mail.deps, adminId, verificationId, { approved: true }, now)).toEqual({ organizerSlug: organizer.slug });

    expect(await profile(organizer.id)).toMatchObject({ verificationStatus: "verified", verifiedAt: now });
    const [row] = await db.select().from(organizerVerifications).where(eq(organizerVerifications.id, verificationId));
    expect(row).toMatchObject({ status: "approved", reviewedBy: adminId, reviewedAt: now, rejectionReason: null });
    const [entry] = await db.select().from(auditLogs).where(eq(auditLogs.action, "organizer.verified"));
    expect(entry).toMatchObject({ actorId: adminId, targetId: organizer.id, metadata: { verificationId } });
    expect(mail.sent).toHaveLength(1);
    expect(mail.sent[0]).toMatchObject({ to: organizer.email, subject: "Your organizer profile is verified" });
    const [notice] = await db.select().from(notifications).where(eq(notifications.userId, organizer.userId));
    expect(notice).toMatchObject({ type: "verification_update", link: "/organizer/wallet" });

    // Deciding twice is refused.
    await expectError(decideVerification(db, mail.deps, adminId, verificationId, { approved: false, reason: "Changed my mind about it." }, now), "CONFLICT");
    expect((await profile(organizer.id)).verificationStatus).toBe("verified");
  });

  it("rejects with a reason, after which the organizer can send new documents", async () => {
    const { organizer, verificationId, files, deps } = await pending();
    const mail = mailbox();
    await decideVerification(db, mail.deps, adminId, verificationId, { approved: false, reason: "The ID photo is too blurry to read." }, now);

    expect((await profile(organizer.id)).verificationStatus).toBe("rejected");
    expect(await latestVerification(db, organizer.id)).toMatchObject({ status: "rejected", rejectionReason: "The ID photo is too blurry to read." });
    expect(mail.sent[0].text).toContain("The ID photo is too blurry to read.");

    await submitVerification(db, deps, as(organizer), [await uploadDocument(files, organizer.id, "government_id")]);
    expect((await profile(organizer.id)).verificationStatus).toBe("pending");
    expect(await latestVerification(db, organizer.id)).toMatchObject({ status: "pending", rejectionReason: null });
  });
});

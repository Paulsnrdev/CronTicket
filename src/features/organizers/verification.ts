import { randomBytes } from "node:crypto";

import { desc, eq } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import * as schema from "@/db/schema";
import type { VerificationDocument } from "@/db/schema";
import { signedPrivateUpload, type CloudinaryConfig, type PrivateFile } from "@/lib/cloudinary";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";

import { DOCUMENT_KINDS, type DocumentKind, type SubmittedDocument } from "./schemas";

const { auditLogs, organizerProfiles, organizerVerifications } = schema;

type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

// Statuses from which an organizer can (re)submit documents.
const CAN_SUBMIT = new Set(["unverified", "rejected"]);
const NONCE = /^[a-f0-9]{16}$/;

const documentPrefix = (organizerId: string, kind: DocumentKind) => `cronticket/verifications/${organizerId}/${kind}-`;

async function requireCanSubmit(db: Db, organizerId: string) {
  const [organizer] = await db.select({ status: organizerProfiles.verificationStatus }).from(organizerProfiles).where(eq(organizerProfiles.id, organizerId));
  if (!organizer) throw new AppError("NOT_FOUND", "Organizer not found.");
  if (!CAN_SUBMIT.has(organizer.status)) throw new AppError("CONFLICT", organizer.status === "pending" ? "Your documents are already being reviewed." : "Your profile is already verified.");
}

// Signed fields for the browser to upload one document straight to Cloudinary, as a private file
// under this organizer's own path.
export async function startDocumentUpload(db: Db, config: CloudinaryConfig, organizerId: string, kind: DocumentKind, now: Date) {
  await requireCanSubmit(db, organizerId);
  return signedPrivateUpload(config, documentPrefix(organizerId, kind) + randomBytes(8).toString("hex"), now);
}

export type VerificationDeps = {
  // Cloudinary Admin API lookup (findPrivateFile); faked in tests.
  findFile: (publicId: string) => Promise<PrivateFile | null>;
};

const ACCEPTED_FORMATS = new Set(["jpg", "png", "webp", "pdf"]);

// Sends the organizer's documents for review. Each must be a private file at a path this organizer
// was given for that kind of document, and Cloudinary must confirm it's there.
export async function submitVerification(db: Db, deps: VerificationDeps, actor: { userId: string; organizerId: string }, submitted: SubmittedDocument[]) {
  await requireCanSubmit(db, actor.organizerId);
  const documents: VerificationDocument[] = [];
  for (const document of submitted) {
    const prefix = documentPrefix(actor.organizerId, document.kind);
    if (!document.publicId.startsWith(prefix) || !NONCE.test(document.publicId.slice(prefix.length))) {
      throw new AppError("VALIDATION_ERROR", "That upload isn't one of your documents.");
    }
    const file = await deps.findFile(document.publicId).catch((error: unknown) => {
      logger.error("Verification document lookup failed", { error: String(error) });
      throw new AppError("UPSTREAM", "We couldn't check your documents just now. Try again in a minute.");
    });
    if (!file || !ACCEPTED_FORMATS.has(file.format)) {
      throw new AppError("VALIDATION_ERROR", `Upload your ${DOCUMENT_KINDS[document.kind].label.toLowerCase()} again.`);
    }
    documents.push({ kind: document.kind, publicId: document.publicId, format: file.format, pages: file.pages });
  }

  await db.transaction(async (tx) => {
    const [organizer] = await tx.select().from(organizerProfiles).where(eq(organizerProfiles.id, actor.organizerId)).for("update");
    if (!organizer || !CAN_SUBMIT.has(organizer.verificationStatus)) throw new AppError("CONFLICT", "Your documents are already being reviewed.");
    const [verification] = await tx.insert(organizerVerifications).values({ organizerId: organizer.id, documents }).returning({ id: organizerVerifications.id });
    await tx.update(organizerProfiles).set({ verificationStatus: "pending" }).where(eq(organizerProfiles.id, organizer.id));
    await tx.insert(auditLogs).values({
      actorId: actor.userId,
      action: "organizer.verification_submitted",
      targetType: "organizer_profile",
      targetId: organizer.id,
      metadata: { verificationId: verification.id, kinds: documents.map((d) => d.kind) },
    });
  });
}

// The organizer's latest submission: when it was sent and, if rejected, why.
export async function latestVerification(db: Db, organizerId: string) {
  const [verification] = await db
    .select({ status: organizerVerifications.status, createdAt: organizerVerifications.createdAt, rejectionReason: organizerVerifications.rejectionReason })
    .from(organizerVerifications)
    .where(eq(organizerVerifications.organizerId, organizerId))
    .orderBy(desc(organizerVerifications.createdAt))
    .limit(1);
  return verification ?? null;
}
